import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EntityType,
  Prisma,
  UserRole,
  UserStatus,
  VersionStatus,
} from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { CreateAssignmentDto } from './dto/create-assignment.dto';
import { AssignmentCreationResponse, AssignmentsResponse } from './assignment.response';
import {
  AssignmentPlan,
  AssignmentRequest,
  AssignmentTarget,
  TeamCourseDue,
  TeamRoster,
} from './assignment.types';
import { MIN_DUE_NOTICE_HOURS, hasMinimumNotice } from './due-dates';
import { calculateProgressPercentage } from './progress';

const COURSE_ASSIGNMENT_SELECT = {
  id: true,
  status: true,
  startedAt: true,
  dueAt: true,
  _count: {
    select: { moduleProgress: { where: { completedAt: { not: null } } } },
  },
  courseVersion: {
    select: {
      id: true,
      course: {
        select: {
          id: true,
          title: true
        }
      },
      _count: {select: {modules: true}}
    }
  },
} satisfies Prisma.CourseAssignmentSelect;

@Injectable()
export class AssignmentsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async assignToTeam(
    workspaceId: string,
    authorId: string,
    { courseId, teamId, dueAt }: CreateAssignmentDto,
  ): Promise<AssignmentCreationResponse> {
    const request: AssignmentRequest = {
      workspaceId,
      authorId,
      courseId,
      teamId,
      requestedDueAt: this.parseDueAt(dueAt),
    };
    return this.handleConcurrentAssignment(() =>
      this.tenantPrisma.$transaction((tx) => this.assignInTransaction(tx, request)),
    );
  }

  private parseDueAt(dueAtInput: string | undefined): Date | null {
    const dueAt = dueAtInput ? new Date(dueAtInput) : null;
    if (!hasMinimumNotice(dueAt)) {
      throw new BadRequestException(
        `El plazo debe estar al menos ${MIN_DUE_NOTICE_HOURS} horas en el futuro`,
      );
    }
    return dueAt;
  }

  private async handleConcurrentAssignment<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw new ConflictException('Otra solicitud asignó el curso al equipo al mismo tiempo');
      }
      throw error;
    }
  }

  private async assignInTransaction(
    tx: Prisma.TransactionClient,
    request: AssignmentRequest,
  ): Promise<AssignmentCreationResponse> {
    const target = await this.buildTarget(tx, request);
    const plan: AssignmentPlan = {
      target,
      roster: await this.buildRoster(tx, target),
      teamCourse: await this.findTeamCourse(tx, target),
    };

    const dueAt = await this.prepareTeamCourse(tx, plan);
    const created = await this.createAssignments(tx, plan, dueAt);
    await this.auditIfChanged(tx, plan, created);
    return this.buildCreationResponse(plan, dueAt, created);
  }

  private async buildTarget(
    tx: Prisma.TransactionClient,
    request: AssignmentRequest,
  ): Promise<AssignmentTarget> {
    const course = await this.findPublishedCourse(tx, request.courseId);
    const team = await this.findTeam(tx, request.teamId);
    return {
      ...request,
      courseTitle: course.title,
      courseVersionId: course.versionId,
      teamName: team.name,
    };
  }

  private async findPublishedCourse(
    tx: Prisma.TransactionClient,
    courseId: string,
  ): Promise<{ title: string; versionId: string }> {
    const course = await tx.course.findUnique({
      where: { id: courseId },
      select: {
        title: true,
        versions: { where: { status: VersionStatus.published }, select: { id: true } },
      },
    });
    if (!course) {
      throw new NotFoundException(`No existe un curso con id ${courseId}`);
    }
    const [publishedVersion] = course.versions;
    if (!publishedVersion) {
      throw new ConflictException('El curso no tiene una versión publicada');
    }
    return { title: course.title, versionId: publishedVersion.id };
  }

  private async findTeam(tx: Prisma.TransactionClient, teamId: string): Promise<{ name: string }> {
    const team = await tx.team.findUnique({ where: { id: teamId }, select: { name: true } });
    if (!team) {
      throw new NotFoundException(`No existe un equipo con id ${teamId}`);
    }
    return team;
  }

  private async buildRoster(
    tx: Prisma.TransactionClient,
    { teamId, courseId }: AssignmentTarget,
  ): Promise<TeamRoster> {
    const memberIds = await this.findActiveCollaboratorIds(tx, teamId);
    const newIds = await this.findMembersWithoutCourse(tx, memberIds, courseId);
    return { memberIds, newIds };
  }

  private async findActiveCollaboratorIds(
    tx: Prisma.TransactionClient,
    teamId: string,
  ): Promise<string[]> {
    const members = await tx.teamUser.findMany({
      where: {
        teamId,
        leftAt: null,
        membership: { status: UserStatus.active, role: UserRole.collaborator },
      },
      select: { userId: true },
    });
    if (members.length === 0) {
      throw new BadRequestException('El equipo no tiene colaboradores activos');
    }
    return members.map(({ userId }) => userId);
  }

  private async findMembersWithoutCourse(
    tx: Prisma.TransactionClient,
    memberIds: string[],
    courseId: string,
  ): Promise<string[]> {
    const assigned = await tx.courseAssignment.findMany({
      where: { userId: { in: memberIds }, courseVersion: { courseId } },
      select: { userId: true },
    });
    const assignedIds = new Set(assigned.map(({ userId }) => userId));
    return memberIds.filter((userId) => !assignedIds.has(userId));
  }

  private findTeamCourse(
    tx: Prisma.TransactionClient,
    { teamId, courseVersionId }: AssignmentTarget,
  ): Promise<TeamCourseDue | null> {
    return tx.teamCourse.findUnique({
      where: { teamId_courseVersionId: { teamId, courseVersionId } },
      select: { dueAt: true },
    });
  }

  private async prepareTeamCourse(
    tx: Prisma.TransactionClient,
    { target, roster, teamCourse }: AssignmentPlan,
  ): Promise<Date | null> {
    if (teamCourse) {
      return this.reuseTeamCourse(teamCourse.dueAt, roster.newIds);
    }
    await this.createTeamCourse(tx, target);
    return target.requestedDueAt;
  }

  private reuseTeamCourse(teamDueAt: Date | null, newIds: string[]): Date | null {
    this.ensureMissingMembers(newIds);
    this.ensureTeamDueAtNotice(teamDueAt);
    return teamDueAt;
  }

  private ensureMissingMembers(newIds: string[]): void {
    if (newIds.length === 0) {
      throw new ConflictException('El curso ya está asignado a todos los colaboradores del equipo');
    }
  }

  private ensureTeamDueAtNotice(teamDueAt: Date | null): void {
    if (!hasMinimumNotice(teamDueAt)) {
      throw new BadRequestException(
        `El plazo del equipo vence en menos de ${MIN_DUE_NOTICE_HOURS} horas`,
      );
    }
  }

  private async createTeamCourse(
    tx: Prisma.TransactionClient,
    { workspaceId, authorId, teamId, courseVersionId, requestedDueAt }: AssignmentTarget,
  ): Promise<void> {
    await tx.teamCourse.create({
      data: { workspaceId, teamId, courseVersionId, assignedBy: authorId, dueAt: requestedDueAt },
    });
  }

  private async createAssignments(
    tx: Prisma.TransactionClient,
    { target, roster }: AssignmentPlan,
    dueAt: Date | null,
  ): Promise<number> {
    const { workspaceId, authorId, teamId, courseVersionId } = target;
    const { count } = await tx.courseAssignment.createMany({
      data: roster.newIds.map((userId) => ({
        workspaceId,
        teamId,
        userId,
        courseVersionId,
        assignedBy: authorId,
        dueAt,
      })),
      skipDuplicates: true,
    });
    return count;
  }

  private async auditIfChanged(
    tx: Prisma.TransactionClient,
    plan: AssignmentPlan,
    created: number,
  ): Promise<void> {
    if (!this.hasAssignmentChanged(plan, created)) return;
    await this.auditAssignment(tx, plan.target, created);
  }

  private hasAssignmentChanged({ teamCourse }: AssignmentPlan, created: number): boolean {
    const isNewTeamCourse = teamCourse === null;
    return isNewTeamCourse || created > 0;
  }

  private async auditAssignment(
    tx: Prisma.TransactionClient,
    { workspaceId, authorId, courseId, courseTitle, teamName }: AssignmentTarget,
    created: number,
  ): Promise<void> {
    await tx.auditEvent.create({
      data: {
        workspaceId,
        authorUserId: authorId,
        entityType: EntityType.course,
        entityId: courseId,
        description: `Curso "${courseTitle}" asignado al equipo "${teamName}" (${created} miembros nuevos)`,
      },
    });
  }

  private buildCreationResponse(
    { target, roster }: AssignmentPlan,
    dueAt: Date | null,
    created: number,
  ): AssignmentCreationResponse {
    return {
      courseId: target.courseId,
      teamId: target.teamId,
      dueAt,
      createdAssignmentsCount: created,
      skippedAssignmentsCount: roster.memberIds.length - created,
    };
  }

  async listForUser(
    userId: string,
  ): Promise<AssignmentsResponse[]> {
    
    const assignments = await this.tenantPrisma.courseAssignment.findMany({
      where: { userId },
      select: COURSE_ASSIGNMENT_SELECT,
      orderBy: [{ dueAt: {sort: 'asc', nulls: 'last'}}]
    });

    return assignments.map(({ id, courseVersion, _count, ...assignment }) => {
      const totalModules = courseVersion._count.modules;
      return {
        assignmentId: id.toString(),
        courseId: courseVersion.course.id,
        courseVersionId: courseVersion.id,
        title: courseVersion.course.title,
        ...assignment,
        progressPercentage: calculateProgressPercentage(_count.moduleProgress, totalModules),
      };
    });
  }
}
