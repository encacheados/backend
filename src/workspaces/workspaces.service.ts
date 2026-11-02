import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EntityType, Prisma, UserRole, UserStatus } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { UserResponse, UsersService } from '../users/users.service';
import { AddMemberDto, InvitableRole } from './dto/add-member.dto';
import { ListMembersQueryDto } from './dto/list-members-query.dto';
import { AuthenticatedUser } from '../auth/authenticated-user';

export interface UserWorkspaceSummary {
  id: string;
  name: string;
  role: UserRole;
  members: number;
  companyName: string;
  createdAt: string;
}

interface UserData {
  id: string;
  name: string;
}

interface WorkspaceData {
  id: string;
  name: string;
}

export interface WorkspaceContext {
  user: UserData;
  workspace: WorkspaceData;
}

export interface WorkspaceMember extends UserResponse {
  role: UserRole;
  status: UserStatus
}

export interface WorkspaceMemberList {
  members: WorkspaceMember[];
  total: number;
}

const USER_WORKSPACE_LIST_SELECT = {
  role: true,
  workspace: {
    select: {
      id: true,
      name: true,
      createdAt: true,
      organization: { select: { name: true } },
      _count: {
        select: { members: { where: { status: UserStatus.active } } },
      },
    },
  },
} satisfies Prisma.UserWorkspaceSelect;

const WORKSPACE_MEMBER_SELECT = {
  role: true,
  status: true,
  user: { 
    select: { 
      id: true, 
      name: true, 
      email: true, 
      rut: true 
    } 
  },
} satisfies Prisma.UserWorkspaceSelect;

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient,
    private readonly usersService: UsersService,
  ) {}

  async getContext(
    currentUser: AuthenticatedUser,
    workspaceId: string
  ): Promise<WorkspaceContext> {
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId }, 
      select: { name: true }
    });
    if (!workspace) {
      throw new NotFoundException("No hay un workspace con el id otorgado")
    }
    return {
      user: {id: currentUser.id, name: currentUser.name},
      workspace: {id: workspaceId, name: workspace.name}
    }
  }

  async listForUser(userId: string): Promise<UserWorkspaceSummary[]> {
    const memberships = await this.prisma.userWorkspace.findMany({
      where: { userId, status: UserStatus.active },
      select: USER_WORKSPACE_LIST_SELECT,
      orderBy: { workspace: { name: 'asc' } },
    });
    return memberships.map(({ role, workspace }) => ({
      id: workspace.id,
      name: workspace.name,
      role,
      members: workspace._count.members,
      companyName: workspace.organization.name,
      createdAt: workspace.createdAt.toISOString().slice(0, 10),
    }));

  }

  async addMember(
    workspaceId: string,
    invitedById: string,
    dto: AddMemberDto,
  ): Promise<UserResponse> {
    const { rut, role } = dto;
    try {
      return await this.tenantPrisma.$transaction(async (tx) => {
        const user = await this.usersService.findByRut(rut, tx);
        if (!user) {
          throw this.userNotFound();
        }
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

  async listMembers({ role, status, skip, take }: ListMembersQueryDto): Promise<WorkspaceMemberList> {
    const where = { status, role };
    const [memberships, total] = await this.tenantPrisma.$transaction([
      this.tenantPrisma.userWorkspace.findMany({
        where,
        select: WORKSPACE_MEMBER_SELECT,
        orderBy: [{ user: { name: 'asc' } }, { userId: 'asc' }],
        skip,
        take,
      }),
      this.tenantPrisma.userWorkspace.count({ where }),
    ]);
    return {
      members: memberships.map(({ role, user, status }) => ({ ...user, role, status })),
      total,
    };
  }

  async lookupUserByRut(rut: string): Promise<UserResponse> {
    const user = await this.usersService.findByRut(rut);
    if (!user) {
      throw this.userNotFound();
    }
    return user;
  }

  private userNotFound(): NotFoundException {
    return new NotFoundException('No existe un usuario con ese rut');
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
