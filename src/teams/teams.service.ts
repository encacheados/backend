import { Injectable } from '@nestjs/common';
import { compliancePercentage } from '../assignments/compliance';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';

export interface TeamComplianceResponse {
  teamId: string;
  teamName: string;
  compliancePercentage: number | null;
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
}
