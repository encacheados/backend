import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { compliancePercentage } from '../assignments/compliance';
import { EntityType, Prisma, UserRole, UserStatus } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { ListTeamsQueryDto } from './dto/list-teams-query.dto';

export interface TeamComplianceResponse {
  teamId: string;
  teamName: string;
  compliancePercentage: number | null;
}

export interface TeamCreationResponse {
  id: string,
  name: string,
  members: string[]
}

export interface TeamMember {
  id: string;
  name: string;
  status: UserStatus;
}

export interface TeamWithMembers {
  id: string;
  name: string;
  members: TeamMember[];
}

export interface TeamList {
  teams: TeamWithMembers[];
}

interface TeamRef {
  id: string;
  name: string;
}

interface Collaborator {
  userId: string;
  email: string;
}

@Injectable()
export class TeamsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listTeams({ status }: ListTeamsQueryDto): Promise<TeamList> {
    const teams = await this.tenantPrisma.team.findMany({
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
    const teams = await this.tenantPrisma.team.findMany({
      select: {
        id: true,
        name: true,
        assignments: {
          where: { dueAt: { lt: new Date() } },
          select: { status: true, completedAt: true, dueAt: true },
        },
      },
    });

    return teams.map(({ id, name, assignments }) => ({
      teamId: id,
      teamName: name,
      compliancePercentage: compliancePercentage(assignments),
    }));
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
        await tx.auditEvent.create({
          data: {
            workspaceId,
            authorUserId: authorId,
            entityType: EntityType.team,
            entityId: team.id,
            description: `Equipo "${team.name}" creado con ${userIds.length} miembros`,
          },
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
    await tx.auditEvent.createMany({
      data: members.map(({ userId, email }) => ({
        workspaceId,
        authorUserId: authorId,
        entityType: EntityType.user,
        entityId: userId,
        description: `Usuario ${email} ${formerIds.has(userId) ? 'reincorporado' : 'agregado'} al equipo "${team.name}"`,
      })),
    });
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
