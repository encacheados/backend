import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AssignmentOutcome } from '../assignments/assignment.types';
import { buildTeamDueAssignments, compliancePercentage } from '../assignments/compliance';
import { EntityType, Prisma, UserRole, UserStatus } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { ListTeamsQueryDto } from './dto/list-teams-query.dto';
import { RemoveMembersDto } from './dto/remove-members.dto';
import { TeamComplianceResponse, TeamCreationResponse, TeamList } from './team.response';
import {
  Collaborator,
  MemberRemoval,
  TeamDeparture,
  TeamRef,
  TeamWithDueCourses,
} from './teams.types';
import { recordAudit, recordAudits } from '../common/audit-events/record-audit';
import { buildTeamWithAssignmentsWhere } from './team-members';

@Injectable()
export class TeamsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listTeams({ status, hasAssignments }: ListTeamsQueryDto): Promise<TeamList> {
    const teams = await this.tenantPrisma.team.findMany({
      where: hasAssignments ? buildTeamWithAssignmentsWhere() : undefined,
      select: {
        id: true,
        name: true,
        members: {
          where: { leftAt: null, membership: { status } },
          select: {
            membership: {
              select: { status: true, user: { select: { id: true, name: true } } },
            },
          },
          orderBy: [{ membership: { user: { name: 'asc' } } }, { userId: 'asc' }],
        },
      },
      orderBy: { name: 'asc' },
    });

    return {
      teams: teams.map(({ members, ...team }) => ({
        ...team,
        members: members.map(({ membership }) => ({
          ...membership.user,
          status: membership.status,
        })),
      })),
    };
  }

  async getCompliance(): Promise<TeamComplianceResponse[]> {
    const teams = await this.findTeamsWithDueCourses(new Date());
    const outcomes = await this.findMemberOutcomes(teams);
    return teams.map((team) => this.buildTeamCompliance(team, outcomes));
  }

  private async findTeamsWithDueCourses(now: Date): Promise<TeamWithDueCourses[]> {
    const teams = await this.tenantPrisma.team.findMany({
      select: {
        id: true,
        name: true,
        members: { where: { leftAt: null }, select: { userId: true } },
        courses: {
          where: { dueAt: { lt: now } },
          select: {
            dueAt: true,
            courseVersionId: true,
            courseVersion: { select: { courseId: true } },
          },
        },
      },
    });
    return teams.map(({ id, name, members, courses }) => ({
      id,
      name,
      teamCourses: courses.map(({ dueAt, courseVersionId, courseVersion }) => ({
        courseId: courseVersion.courseId,
        courseVersionId,
        dueAt,
        memberIds: members.map(({ userId }) => userId),
      })),
    }));
  }

  private async findMemberOutcomes(teams: TeamWithDueCourses[]): Promise<AssignmentOutcome[]> {
    const teamCourses = teams.flatMap(({ teamCourses }) => teamCourses);
    const assignments = await this.tenantPrisma.courseAssignment.findMany({
      where: {
        userId: { in: teamCourses.flatMap(({ memberIds }) => memberIds) },
        courseVersion: { courseId: { in: teamCourses.map(({ courseId }) => courseId) } },
      },
      select: {
        userId: true,
        courseVersionId: true,
        status: true,
        completedAt: true,
        courseVersion: { select: { courseId: true } },
      },
    });
    return assignments.map(({ courseVersion, ...assignment }) => ({
      ...assignment,
      courseId: courseVersion.courseId,
    }));
  }

  private buildTeamCompliance(
    { id, name, teamCourses }: TeamWithDueCourses,
    outcomes: AssignmentOutcome[],
  ): TeamComplianceResponse {
    return {
      teamId: id,
      teamName: name,
      compliancePercentage: compliancePercentage(buildTeamDueAssignments(teamCourses, outcomes)),
    };
  }


  async createTeam(
    workspaceId: string,
    authorId: string,
    name: string,
    membersIDs: string[],
  ): Promise<TeamCreationResponse> {
    const userIds = [...new Set(membersIDs)];
    try {
      return await this.tenantPrisma.$transaction(async (tx) => {
        const collaborators = await this.findCollaborators(tx, userIds);

        const team = await tx.team.create({
          data: { name, workspaceId },
          select: { id: true, name: true },
        });
        await tx.teamUser.createMany({
          data: userIds.map((userId) => ({ teamId: team.id, userId, workspaceId })),
        });
        await recordAudit(tx, {
          workspaceId,
          authorUserId: authorId,
          entityType: EntityType.team,
          entityId: team.id,
          description: `Equipo "${team.name}" creado con ${userIds.length} miembros`,
        });
        await this.auditJoins(tx, workspaceId, authorId, team, collaborators, new Set());
        return { ...team, members: userIds };
      });
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw this.duplicateName();
      }
      throw error;
    }
  }

  async assignMembers(
    workspaceId: string,
    authorId: string,
    teamId: string,
    membersIDs: string[],
  ): Promise<void> {
    const userIds = [...new Set(membersIDs)];
    try {
      await this.tenantPrisma.$transaction(async (tx) => {
        const team = await tx.team.findUnique({
          where: { id: teamId },
          select: { id: true, name: true },
        });
        if (!team) {
          throw this.teamNotFound(teamId);
        }
        const collaborators = await this.findCollaborators(tx, userIds);

        const memberships = await tx.teamUser.findMany({
          where: { teamId, userId: { in: userIds } },
          select: { userId: true, leftAt: true },
        });
        const activeIds = new Set(
          memberships.filter(({ leftAt }) => leftAt === null).map(({ userId }) => userId),
        );
        const formerIds = new Set(memberships.map(({ userId }) => userId));
        const joining = collaborators.filter(({ userId }) => !activeIds.has(userId));
        if (joining.length === 0) return;

        await tx.teamUser.createMany({
          data: joining.map(({ userId }) => ({ teamId, userId, workspaceId })),
        });
        await this.auditJoins(tx, workspaceId, authorId, team, joining, formerIds);
      });
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw this.concurrentAssignment();
      }
      throw error;
    }
  }

  async removeMembers(
    workspaceId: string,
    authorId: string,
    { teamId, membersIds }: RemoveMembersDto,
  ): Promise<void> {
    const removal: MemberRemoval = {
      workspaceId,
      authorId,
      teamId,
      userIds: [...new Set(membersIds)],
    };
    await this.tenantPrisma.$transaction((tx) => this.removeInTransaction(tx, removal));
  }

  private async removeInTransaction(
    tx: Prisma.TransactionClient,
    removal: MemberRemoval,
  ): Promise<void> {
    const team = await this.findTeamRef(tx, removal.teamId);
    const members = await this.findActiveMembers(tx, removal);
    if (members.length === 0) return;

    await this.markMembersAsLeft(tx, removal);
    await this.auditDepartures(tx, { removal, team, members });
  }

  private async findTeamRef(tx: Prisma.TransactionClient, teamId: string): Promise<TeamRef> {
    const team = await tx.team.findUnique({
      where: { id: teamId },
      select: { id: true, name: true },
    });
    if (!team) {
      throw this.teamNotFound(teamId);
    }
    return team;
  }

  private async findActiveMembers(
    tx: Prisma.TransactionClient,
    { teamId, userIds }: MemberRemoval,
  ): Promise<Collaborator[]> {
    const memberships = await tx.teamUser.findMany({
      where: { teamId, userId: { in: userIds }, leftAt: null },
      select: { userId: true, membership: { select: { user: { select: { email: true } } } } },
    });
    return memberships.map(({ userId, membership }) => ({ userId, email: membership.user.email }));
  }

  private async markMembersAsLeft(
    tx: Prisma.TransactionClient,
    { teamId, userIds }: MemberRemoval,
  ): Promise<void> {
    await tx.teamUser.updateMany({
      where: { teamId, userId: { in: userIds }, leftAt: null },
      data: { leftAt: new Date() },
    });
  }

  private async auditDepartures(
    tx: Prisma.TransactionClient,
    { removal, team, members }: TeamDeparture,
  ): Promise<void> {
    await recordAudits(
      tx,
      members.map(({ userId, email }) => ({
        workspaceId: removal.workspaceId,
        authorUserId: removal.authorId,
        entityType: EntityType.user,
        entityId: userId,
        description: `Usuario ${email} retirado del equipo "${team.name}"`,
      })),
    );
  }

  private async findCollaborators(
    tx: Prisma.TransactionClient,
    userIds: string[],
  ): Promise<Collaborator[]> {
    const memberships = await tx.userWorkspace.findMany({
      where: {
        userId: { in: userIds },
        status: UserStatus.active,
        role: UserRole.collaborator,
      },
      select: { userId: true, user: { select: { email: true } } },
    });
    if (memberships.length !== userIds.length) {
      throw this.invalidMembers();
    }
    return memberships.map(({ userId, user }) => ({ userId, email: user.email }));
  }

  private async auditJoins(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    authorId: string,
    team: TeamRef,
    members: Collaborator[],
    formerIds: Set<string>,
  ): Promise<void> {
    await recordAudits(
      tx,
      members.map(({ userId, email }) => ({
        workspaceId,
        authorUserId: authorId,
        entityType: EntityType.user,
        entityId: userId,
        description: `Usuario ${email} ${formerIds.has(userId) ? 'reincorporado' : 'agregado'} al equipo "${team.name}"`,
      })),
    );
  }

  private invalidMembers(): BadRequestException {
    return new BadRequestException(
      'Todos los miembros deben ser colaboradores activos del workspace',
    );
  }

  private teamNotFound(teamId: string): NotFoundException {
    return new NotFoundException(`No existe un equipo con id ${teamId}`);
  }

  private concurrentAssignment(): ConflictException {
    return new ConflictException('Otro cambio simultáneo agregó a uno de los miembros al equipo');
  }

  private duplicateName(): ConflictException {
    return new ConflictException('Ya existe un equipo con ese nombre en el workspace');
  }
}
