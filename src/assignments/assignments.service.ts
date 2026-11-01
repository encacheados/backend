import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentStatus,
  EntityType,
  Prisma,
  UserRole,
  UserStatus,
  VersionStatus,
} from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { CreateAssignmentDto } from './dto/create-assignment.dto';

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

export type AssignmentsResponse = {
    assignmentId: string,
    courseId: string,
    courseVersionId: string,
    title: string,
    status: AssignmentStatus,
    startedAt: Date | null,
    dueAt: Date | null,
    progressPercentage: number
}

export interface AssignmentCreationResponse {
  courseId: string;
  teamId: string;
  dueAt: Date | null;
  createdAssignmentsCount: number;
  skippedAssignmentsCount: number;
}

@Injectable()
export class AssignmentsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async assignToTeam(
    workspaceId: string,
    authorId: string,
    { courseId, teamId, dueAt: dueAtInput }: CreateAssignmentDto,
  ): Promise<AssignmentCreationResponse> {
    const dueAt = dueAtInput ? new Date(dueAtInput) : null;
    if (dueAt && dueAt <= new Date()) {
      throw new BadRequestException('El plazo debe ser una fecha futura');
    }

    return this.tenantPrisma.$transaction(async (tx) => {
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

      const team = await tx.team.findUnique({
        where: { id: teamId },
        select: { name: true },
      });
      if (!team) {
        throw new NotFoundException(`No existe un equipo con id ${teamId}`);
      }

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

      const memberIds = members.map(({ userId }) => userId);
      const alreadyAssigned = await tx.courseAssignment.findMany({
        where: { userId: { in: memberIds }, courseVersionId: publishedVersion.id },
        select: { userId: true },
      });
      const assignedIds = new Set(alreadyAssigned.map(({ userId }) => userId));
      const newIds = memberIds.filter((userId) => !assignedIds.has(userId));

      await tx.courseAssignment.updateMany({
        where: {
          userId: { in: newIds },
          status: { in: [AssignmentStatus.pending, AssignmentStatus.in_progress] },
          courseVersion: { courseId },
        },
        data: { status: AssignmentStatus.expired },
      });
      const { count } = await tx.courseAssignment.createMany({
        data: newIds.map((userId) => ({
          workspaceId,
          teamId,
          userId,
          courseVersionId: publishedVersion.id,
          assignedBy: authorId,
          dueAt,
        })),
        skipDuplicates: true,
      });

      if (count > 0) {
        await tx.auditEvent.create({
          data: {
            workspaceId,
            authorUserId: authorId,
            entityType: EntityType.course,
            entityId: courseId,
            description: `Curso "${course.title}" asignado a ${count} miembros del equipo "${team.name}"`,
          },
        });
      }

      return {
        courseId,
        teamId,
        dueAt,
        createdAssignmentsCount: count,
        skippedAssignmentsCount: memberIds.length - count,
      };
    });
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
        progressPercentage:
          totalModules === 0 ? 0 : Math.round((_count.moduleProgress / totalModules) * 100),
      };
    });
  }
}
