import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { CollaboratorMetricsResponse, MetricsMember } from './me-metrics.response';
import { MeMetricsService } from './me-metrics.service';

const MEMBER_SELECT = {
  status: true,
  user: { select: { id: true, name: true } },
  teamMemberships: {
    where: { leftAt: null },
    select: { team: { select: { id: true, name: true } } },
    orderBy: { team: { name: 'asc' } },
  },
} satisfies Prisma.UserWorkspaceSelect;

type MemberRow = Prisma.UserWorkspaceGetPayload<{
  select: typeof MEMBER_SELECT;
}>;

@Injectable()
export class CollaboratorMetricsService {
  constructor(
    @InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient,
    private readonly meMetrics: MeMetricsService,
  ) {}

  async summarize(userId: string): Promise<CollaboratorMetricsResponse> {
    const member = await this.findCollaborator(userId);
    const metrics = await this.meMetrics.summarizeForUser(userId);
    return { member: this.toMember(member), ...metrics };
  }

  private async findCollaborator(userId: string): Promise<MemberRow> {
    const member = await this.tenantPrisma.userWorkspace.findFirst({
      where: { userId, role: UserRole.collaborator },
      select: MEMBER_SELECT,
    });
    if (!member) {
      throw new NotFoundException(`No existe un colaborador con id ${userId} en este workspace`);
    }
    return member;
  }

  private toMember({ status, user, teamMemberships }: MemberRow): MetricsMember {
    return { ...user, status, teams: teamMemberships.map(({ team }) => team) };
  }
}
