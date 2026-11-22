import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { recordAudit } from '../courses/access/course-content';
import {
  AssignmentStatus,
  EntityType,
  Prisma,
  UserRole,
  UserStatus,
  VersionStatus,
} from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { buildActiveCollaboratorWhere } from '../teams/team-members';
import { buildAuditEligibleTeamCourseWhere } from './audit-eligibility';
import { buildTargetCounts } from './audit-snapshot';
import { AuditTeamsResponse, CreatedAudit } from './audit.response';
import {
  AUDITOR_NOT_ELIGIBLE,
  AUDIT_COURSE_NOT_FOUND,
  COURSE_NOT_PUBLISHED,
  TEAMS_NOT_ELIGIBLE,
} from './audits-api-errors';
import { CreateAuditDto } from './dto/create-audit.dto';

const COURSE_SELECT = {
  id: true,
  title: true,
  versions: { where: { status: VersionStatus.published }, select: { id: true } },
} satisfies Prisma.CourseSelect;

interface PublishedCourse {
  id: string;
  title: string;
  versionId: string;
}

interface SelectedTeam {
  id: string;
  name: string;
  dueAt: Date | null;
  memberIds: string[];
}

interface MemberAssignment {
  userId: string;
  status: AssignmentStatus;
  completedAt: Date | null;
}

@Injectable()
export class AuditCreationService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listEligibleTeams(courseId: string): Promise<AuditTeamsResponse> {
    const course = await this.tenantPrisma.course.findUnique({
      where: { id: courseId },
      select: COURSE_SELECT,
    });
    if (!course) {
      throw new NotFoundException(AUDIT_COURSE_NOT_FOUND);
    }
    const [version] = course.versions;
    const summary = { id: course.id, title: course.title, courseVersionId: version?.id ?? null };
    if (!version) {
      return { course: summary, teams: [] };
    }
    const teamCourses = await this.tenantPrisma.teamCourse.findMany({
      where: { courseVersionId: version.id, ...buildAuditEligibleTeamCourseWhere() },
      select: {
        dueAt: true,
        team: {
          select: {
            id: true,
            name: true,
            _count: { select: { members: { where: buildActiveCollaboratorWhere() } } },
          },
        },
      },
      orderBy: { team: { name: 'asc' } },
    });
    return {
      course: summary,
      teams: teamCourses.map(({ dueAt, team }) => ({
        id: team.id,
        name: team.name,
        activeCollaboratorCount: team._count.members,
        dueAt,
      })),
    };
  }

  create(workspaceId: string, authorId: string, dto: CreateAuditDto): Promise<CreatedAudit> {
    return this.tenantPrisma.$transaction((tx) => this.createInTransaction(tx, workspaceId, authorId, dto));
  }

  private async createInTransaction(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    authorId: string,
    { auditorId, courseId, teamIds }: CreateAuditDto,
  ): Promise<CreatedAudit> {
    const course = await this.findPublishedCourse(tx, courseId);
    const auditor = await this.findAuditor(tx, workspaceId, auditorId);
    const teams = await this.findSelectedTeams(tx, course.versionId, teamIds);
    const assignments = await this.findAssignments(tx, course.id, teams);

    const capturedAt = new Date();
    const counted = teams.map((team) => ({
      team,
      assignments: team.memberIds.flatMap((userId) => assignments.get(userId) ?? []),
    }));
    const uniqueMemberCount = new Set(
      counted.flatMap(({ assignments }) => assignments.map(({ userId }) => userId)),
    ).size;

    const audit = await tx.complianceAudit.create({
      data: {
        workspaceId,
        auditorId,
        createdById: authorId,
        capturedAt,
        uniqueMemberCount,
        targets: {
          create: counted.map(({ team, assignments }) => ({
            teamId: team.id,
            teamName: team.name,
            courseId: course.id,
            courseVersionId: course.versionId,
            courseTitle: course.title,
            dueAt: team.dueAt,
            ...buildTargetCounts(assignments, team.dueAt, capturedAt),
          })),
        },
      },
      select: { id: true },
    });
    await recordAudit(tx, {
      workspaceId,
      authorUserId: authorId,
      entityType: EntityType.auditor,
      entityId: audit.id,
      description: `Auditoría de "${course.title}" creada para ${auditor.name} con ${teams.length} equipo(s)`,
    });

    return {
      id: audit.id,
      capturedAt,
      auditor: { id: auditorId, name: auditor.name },
      course: { id: course.id, title: course.title, courseVersionId: course.versionId },
      teams: teams.map(({ id, name }) => ({ id, name })),
    };
  }

  private async findPublishedCourse(
    tx: Prisma.TransactionClient,
    courseId: string,
  ): Promise<PublishedCourse> {
    const course = await tx.course.findUnique({ where: { id: courseId }, select: COURSE_SELECT });
    if (!course) {
      throw new NotFoundException(AUDIT_COURSE_NOT_FOUND);
    }
    const [version] = course.versions;
    if (!version) {
      throw new ConflictException(COURSE_NOT_PUBLISHED);
    }
    return { id: course.id, title: course.title, versionId: version.id };
  }

  private async findAuditor(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    auditorId: string,
  ): Promise<{ name: string }> {
    const membership = await tx.userWorkspace.findUnique({
      where: { userId_workspaceId: { userId: auditorId, workspaceId } },
      select: { role: true, status: true, user: { select: { name: true } } },
    });
    if (membership?.role !== UserRole.auditor || membership.status !== UserStatus.active) {
      throw new ConflictException(AUDITOR_NOT_ELIGIBLE);
    }
    return membership.user;
  }

  private async findSelectedTeams(
    tx: Prisma.TransactionClient,
    courseVersionId: string,
    teamIds: string[],
  ): Promise<SelectedTeam[]> {
    const teamCourses = await tx.teamCourse.findMany({
      where: { courseVersionId, teamId: { in: teamIds }, ...buildAuditEligibleTeamCourseWhere() },
      select: {
        dueAt: true,
        team: {
          select: {
            id: true,
            name: true,
            members: { where: buildActiveCollaboratorWhere(), select: { userId: true } },
          },
        },
      },
      orderBy: { team: { name: 'asc' } },
    });
    if (teamCourses.length !== teamIds.length) {
      throw new ConflictException(TEAMS_NOT_ELIGIBLE);
    }
    return teamCourses.map(({ dueAt, team }) => ({
      id: team.id,
      name: team.name,
      dueAt,
      memberIds: team.members.map(({ userId }) => userId),
    }));
  }

  private async findAssignments(
    tx: Prisma.TransactionClient,
    courseId: string,
    teams: SelectedTeam[],
  ): Promise<Map<string, MemberAssignment>> {
    const assignments = await tx.courseAssignment.findMany({
      where: {
        userId: { in: [...new Set(teams.flatMap(({ memberIds }) => memberIds))] },
        courseVersion: { courseId },
      },
      select: { userId: true, status: true, completedAt: true },
    });
    return new Map(assignments.map((assignment) => [assignment.userId, assignment]));
  }
}
