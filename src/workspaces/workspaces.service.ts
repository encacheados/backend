import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityType, Prisma, UserStatus } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { UserResponse } from '../users/user.response';
import { UsersService } from '../users/users.service';
import { buildTeamWithAssignmentsWhere } from '../teams/team-members';
import { AddMemberDto, InvitableRole } from './dto/add-member.dto';
import { ListMembersQueryDto } from './dto/list-members-query.dto';
import { AuthenticatedUser } from '../auth/authenticated-user';
import {
  UserWorkspaceSummary,
  WorkspaceContext,
  WorkspaceMemberList,
} from './workspace.response';
import { recordAudit, recordAudits } from '../common/audit-events/record-audit';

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
        await recordAudit(tx, {
          workspaceId,
          authorUserId: invitedById,
          entityType: EntityType.user,
          entityId: user.id,
          description: `Usuario ${user.email} agregado como ${role}`,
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

  async listMembers({
    role,
    status,
    hasAssignments,
    skip,
    take,
  }: ListMembersQueryDto): Promise<WorkspaceMemberList> {
    const where = {
      status,
      role,
      ...(hasAssignments && {
        teamMemberships: { some: { leftAt: null, team: buildTeamWithAssignmentsWhere() } },
      }),
    };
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

  async deactivateMember(workspaceId: string, authorId: string, userId: string): Promise<void> {
    if (userId === authorId) {
      throw new BadRequestException('No puedes desactivar tu propia membresía');
    }
    await this.tenantPrisma.$transaction(async (tx) => {
      const { count } = await tx.userWorkspace.updateMany({
        where: { userId, status: UserStatus.active },
        data: { status: UserStatus.inactive, deactivatedAt: new Date() },
      });
      if (count === 0) {
        const membership = await tx.userWorkspace.findUnique({
          where: { userId_workspaceId: { userId, workspaceId } },
          select: { status: true },
        });
        if (!membership) {
          throw new NotFoundException('El usuario no es miembro del workspace');
        }
        return;
      }
      await recordAudit(tx, {
        workspaceId,
        authorUserId: authorId,
        entityType: EntityType.user,
        entityId: userId,
        description: `Usuario ${userId} desactivado del workspace`,
      });
      await this.unassignFromCourses(tx, workspaceId, authorId, userId);
    });
  }

  private async unassignFromCourses(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    authorId: string,
    userId: string,
  ): Promise<void> {
    const courses = await tx.course.findMany({
      where: { instructorId: userId },
      select: { id: true, title: true },
    });
    if (courses.length === 0) return;

    await tx.course.updateMany({
      where: { id: { in: courses.map(({ id }) => id) }, instructorId: userId },
      data: { instructorId: null },
    });
    await recordAudits(
      tx,
      courses.map(({ id, title }) => ({
        workspaceId,
        authorUserId: authorId,
        entityType: EntityType.course,
        entityId: id,
        description: `Usuario ${userId} quitado como instructor del curso "${title}" al desactivarlo del workspace`,
      })),
    );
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
