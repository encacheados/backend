import { Injectable } from '@nestjs/common';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { AssignmentStatus, Prisma, VersionStatus } from '../generated/prisma/client';

export interface SummaryResponse {
  activeCourses: number;
  draftCourses: number;
  enrolledPeople: number;
  compliancePercentage: number | null;
}

interface DueAssignment {
  status: AssignmentStatus;
  completedAt: Date | null;
  dueAt: Date | null;
}

@Injectable()
export class DashboardService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async getSummary(): Promise<SummaryResponse> {
    const [activeCourses, draftCourses, enrolledPeople, dueAssignments] =
      await this.tenantPrisma.$transaction(
        [
          this.tenantPrisma.course.count({
            where: { versions: { some: { status: VersionStatus.published } } },
          }),
          this.tenantPrisma.course.count({
            where: { versions: { some: { status: VersionStatus.draft } } },
          }),
          this.tenantPrisma.courseAssignment.findMany({
            distinct: ['userId'],
            select: { userId: true },
          }),
          this.tenantPrisma.courseAssignment.findMany({
            where: { dueAt: { lt: new Date() } },
            select: { status: true, completedAt: true, dueAt: true },
          }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );

    return {
      activeCourses,
      draftCourses,
      enrolledPeople: enrolledPeople.length,
      compliancePercentage: this.compliancePercentage(dueAssignments),
    };
  }

  private compliancePercentage(dueAssignments: DueAssignment[]): number | null {
    if (dueAssignments.length === 0) return null;

    const completedOnTime = dueAssignments.filter(
      ({ status, completedAt, dueAt }) =>
        status === AssignmentStatus.completed &&
        completedAt !== null &&
        dueAt !== null &&
        completedAt <= dueAt,
    ).length;
    return Math.round((completedOnTime / dueAssignments.length) * 100);
  }
}
