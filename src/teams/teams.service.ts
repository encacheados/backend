import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { compliancePercentage } from '../assignments/compliance';
import { EntityType, UserStatus } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';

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

@Injectable()
export class TeamsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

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
        const activeMembers = await tx.userWorkspace.count({
          where: { userId: { in: userIds }, status: UserStatus.active },
        });
        if (activeMembers !== userIds.length) {
          throw this.invalidMembers();
        }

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
        return { ...team, members: userIds };
      });
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw this.duplicateName();
      }
      throw error;
    }
  }

  private invalidMembers(): BadRequestException {
    return new BadRequestException('Todos los miembros deben ser miembros activos del workspace');
  }

  private duplicateName(): ConflictException {
    return new ConflictException('Ya existe un equipo con ese nombre en el workspace');
  }
}
