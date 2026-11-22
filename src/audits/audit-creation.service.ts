import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { recordAudit } from '../common/audit-events/record-audit';
import {
  EntityType,
  Prisma,
  UserRole,
  UserStatus,
  VersionStatus,
} from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { buildActiveCollaboratorWhere } from '../teams/team-members';
import { buildAuditEligibleTeamCourseWhere } from './audit-eligibility';
import { buildSnapshot, collectMemberIds } from './audit-snapshot';
import { AuditTeamOption, AuditTeamsResponse, CreatedAudit } from './audit.response';
import {
  AUDITOR_NOT_ELIGIBLE,
  AUDIT_COURSE_NOT_FOUND,
  COURSE_NOT_PUBLISHED,
  TEAMS_NOT_ELIGIBLE,
} from './audits-api-errors';
import {
  AuditSelection,
  AuditSnapshot,
  Auditor,
  MemberAssignment,
  PublishedCourse,
  SnapshotTeam,
  TeamSnapshot,
} from './audits.types';
import { CreateAuditDto } from './dto/create-audit.dto';

const COURSE_SELECT = {
  id: true,
  title: true,
  versions: { where: { status: VersionStatus.published }, select: { id: true } },
} satisfies Prisma.CourseSelect;

const TEAM_OPTION_SELECT = {
  dueAt: true,
  team: {
    select: {
      id: true,
      name: true,
      _count: { select: { members: { where: buildActiveCollaboratorWhere() } } },
    },
  },
} satisfies Prisma.TeamCourseSelect;

const SELECTED_TEAM_SELECT = {
  dueAt: true,
  team: {
    select: {
      id: true,
      name: true,
      members: { where: buildActiveCollaboratorWhere(), select: { userId: true } },
    },
  },
} satisfies Prisma.TeamCourseSelect;

type CourseRow = Prisma.CourseGetPayload<{ select: typeof COURSE_SELECT }>;
type TeamOptionRow = Prisma.TeamCourseGetPayload<{ select: typeof TEAM_OPTION_SELECT }>;
type SelectedTeamRow = Prisma.TeamCourseGetPayload<{ select: typeof SELECTED_TEAM_SELECT }>;

@Injectable()
export class AuditCreationService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listEligibleTeams(courseId: string): Promise<AuditTeamsResponse> {
    const course = await this.findCourse(this.tenantPrisma, courseId);
    const versionId = findPublishedVersionId(course);
    const summary = { id: course.id, title: course.title, courseVersionId: versionId };
    if (!versionId) {
      return { course: summary, teams: [] };
    }
    const teams = await this.findTeamOptions(versionId);
    return { course: summary, teams: teams.map(toTeamOption) };
  }

  create(workspaceId: string, authorId: string, dto: CreateAuditDto): Promise<CreatedAudit> {
    return this.tenantPrisma.$transaction((tx) =>
      this.createInTransaction(tx, workspaceId, authorId, dto),
    );
  }

  private async createInTransaction(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    authorId: string,
    dto: CreateAuditDto,
  ): Promise<CreatedAudit> {
    const selection = await this.validateSelection(tx, workspaceId, authorId, dto);
    const assignments = await this.findAssignments(tx, selection);
    const snapshot = buildSnapshot(selection.teams, assignments, new Date());
    const auditId = await this.saveAudit(tx, selection, snapshot);
    await this.recordCreation(tx, selection, auditId);
    return toCreatedAudit(auditId, selection, snapshot);
  }

  private async validateSelection(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    authorId: string,
    { auditorId, courseId, teamIds }: CreateAuditDto,
  ): Promise<AuditSelection> {
    const course = await this.findPublishedCourse(tx, courseId);
    const auditor = await this.findAuditor(tx, workspaceId, auditorId);
    const teams = await this.findSelectedTeams(tx, course.versionId, teamIds);
    return { workspaceId, authorId, auditor, course, teams };
  }

  private async findCourse(client: Prisma.TransactionClient, courseId: string): Promise<CourseRow> {
    const course = await client.course.findUnique({ where: { id: courseId }, select: COURSE_SELECT });
    if (!course) {
      throw new NotFoundException(AUDIT_COURSE_NOT_FOUND);
    }
    return course;
  }

  private async findPublishedCourse(
    tx: Prisma.TransactionClient,
    courseId: string,
  ): Promise<PublishedCourse> {
    const course = await this.findCourse(tx, courseId);
    const versionId = findPublishedVersionId(course);
    if (!versionId) {
      throw new ConflictException(COURSE_NOT_PUBLISHED);
    }
    return { id: course.id, title: course.title, versionId };
  }

  private findTeamOptions(courseVersionId: string): Promise<TeamOptionRow[]> {
    return this.tenantPrisma.teamCourse.findMany({
      where: { courseVersionId, ...buildAuditEligibleTeamCourseWhere() },
      select: TEAM_OPTION_SELECT,
      orderBy: { team: { name: 'asc' } },
    });
  }

  private async findAuditor(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    auditorId: string,
  ): Promise<Auditor> {
    const membership = await tx.userWorkspace.findUnique({
      where: { userId_workspaceId: { userId: auditorId, workspaceId } },
      select: { role: true, status: true, user: { select: { name: true } } },
    });
    if (!membership || !isActiveAuditor(membership)) {
      throw new ConflictException(AUDITOR_NOT_ELIGIBLE);
    }
    return { id: auditorId, name: membership.user.name };
  }

  private async findSelectedTeams(
    tx: Prisma.TransactionClient,
    courseVersionId: string,
    teamIds: string[],
  ): Promise<SnapshotTeam[]> {
    const teamCourses = await tx.teamCourse.findMany({
      where: { courseVersionId, teamId: { in: teamIds }, ...buildAuditEligibleTeamCourseWhere() },
      select: SELECTED_TEAM_SELECT,
      orderBy: { team: { name: 'asc' } },
    });
    if (teamCourses.length !== teamIds.length) {
      throw new ConflictException(TEAMS_NOT_ELIGIBLE);
    }
    return teamCourses.map(toSelectedTeam);
  }

  private async findAssignments(
    tx: Prisma.TransactionClient,
    { course, teams }: AuditSelection,
  ): Promise<Map<string, MemberAssignment>> {
    const assignments = await tx.courseAssignment.findMany({
      where: { userId: { in: collectMemberIds(teams) }, courseVersion: { courseId: course.id } },
      select: { userId: true, status: true, completedAt: true },
    });
    return new Map(assignments.map((assignment) => [assignment.userId, assignment]));
  }

  private async saveAudit(
    tx: Prisma.TransactionClient,
    { workspaceId, authorId, auditor, course }: AuditSelection,
    { capturedAt, uniqueMemberCount, teams }: AuditSnapshot,
  ): Promise<string> {
    const audit = await tx.complianceAudit.create({
      data: {
        workspaceId,
        auditorId: auditor.id,
        createdById: authorId,
        capturedAt,
        uniqueMemberCount,
        targets: { create: teams.map((snapshot) => toTargetData(course, snapshot)) },
      },
      select: { id: true },
    });
    return audit.id;
  }

  private recordCreation(
    tx: Prisma.TransactionClient,
    { workspaceId, authorId, auditor, course, teams }: AuditSelection,
    auditId: string,
  ): Promise<void> {
    return recordAudit(tx, {
      workspaceId,
      authorUserId: authorId,
      entityType: EntityType.auditor,
      entityId: auditId,
      description: `Auditoría de "${course.title}" creada para ${auditor.name} con ${teams.length} equipo(s)`,
    });
  }
}

function findPublishedVersionId({ versions }: CourseRow): string | null {
  return versions[0]?.id ?? null;
}

function isActiveAuditor({ role, status }: { role: UserRole; status: UserStatus }): boolean {
  return role === UserRole.auditor && status === UserStatus.active;
}

function toTeamOption({ dueAt, team }: TeamOptionRow): AuditTeamOption {
  return {
    id: team.id,
    name: team.name,
    activeCollaboratorCount: team._count.members,
    dueAt,
  };
}

function toSelectedTeam({ dueAt, team }: SelectedTeamRow): SnapshotTeam {
  return {
    id: team.id,
    name: team.name,
    dueAt,
    memberIds: team.members.map(({ userId }) => userId),
  };
}

function toTargetData(
  course: PublishedCourse,
  { team, counts }: TeamSnapshot,
): Prisma.ComplianceAuditTargetUncheckedCreateWithoutAuditInput {
  return {
    teamId: team.id,
    teamName: team.name,
    courseId: course.id,
    courseVersionId: course.versionId,
    courseTitle: course.title,
    dueAt: team.dueAt,
    ...counts,
  };
}

function toCreatedAudit(
  id: string,
  { auditor, course, teams }: AuditSelection,
  { capturedAt }: AuditSnapshot,
): CreatedAudit {
  return {
    id,
    capturedAt,
    auditor,
    course: { id: course.id, title: course.title, courseVersionId: course.versionId },
    teams: teams.map(({ id: teamId, name }) => ({ id: teamId, name })),
  };
}
