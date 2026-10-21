import { ConflictException, Injectable } from '@nestjs/common';
import { EntityType, Prisma, UserRole, UserStatus } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { UserResponse, UsersService } from '../users/users.service';
import { AddMemberDto, InvitableRole } from './dto/add-member.dto';

export interface UserWorkspaceSummary {
  id: string;
  name: string;
  role: UserRole;
}

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient,
    private readonly usersService: UsersService,
  ) {}

  async listForUser(userId: string): Promise<UserWorkspaceSummary[]> {
    const memberships = await this.prisma.userWorkspace.findMany({
      where: { userId, status: UserStatus.active },
      select: { role: true, workspace: { select: { id: true, name: true } } },
      orderBy: { workspace: { name: 'asc' } },
    });
    return memberships.map(({ role, workspace }) => ({ ...workspace, role }));
  }

  async addMember(
    workspaceId: string,
    invitedById: string,
    dto: AddMemberDto,
  ): Promise<UserResponse> {
    const { role, ...userData } = dto;
    try {
      return await this.tenantPrisma.$transaction(async (tx) => {
        const user = await this.usersService.findOrCreate(userData, tx);
        await this.activateMembership(tx, user.id, workspaceId, role);
        await tx.auditEvent.create({
          data: {
            workspaceId,
            authorUserId: invitedById,
            entityType: EntityType.user,
            entityId: user.id,
            description: `Usuario ${user.email} agregado como ${role}`,
          },
        });
        return user;
      });
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw this.alreadyMember();
      }
      throw error;
    }
  }

  private async activateMembership(
    tx: Prisma.TransactionClient,
    userId: string,
    workspaceId: string,
    role: InvitableRole,
  ): Promise<void> {
    const where = { userId_workspaceId: { userId, workspaceId } };
    const membership = await tx.userWorkspace.findUnique({ where, select: { status: true } });

    if (!membership) {
      await tx.userWorkspace.create({ data: { userId, workspaceId, role } });
      return;
    }
    if (membership.status === UserStatus.active) {
      throw this.alreadyMember();
    }
    await tx.userWorkspace.update({
      where,
      data: { role, status: UserStatus.active, deactivatedAt: null },
    });
  }

  private alreadyMember(): ConflictException {
    return new ConflictException('El usuario ya es miembro del workspace');
  }
}
