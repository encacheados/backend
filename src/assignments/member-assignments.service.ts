import { Injectable } from '@nestjs/common';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { AssignmentFactsRow, buildAssignmentFactsSelect, toAssignmentFacts } from './assignment-facts';
import { resolveAssignmentState } from './assignment-state';
import { AssignmentsResponse } from './assignment.response';
import { compareDueDates } from './due-dates';
import { calculateProgressPercentage } from './progress';

@Injectable()
export class MemberAssignmentsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listForUser(userId: string): Promise<AssignmentsResponse[]> {
    const rows = await this.findUserAssignments(userId);
    const now = new Date();
    return rows.map((row) => this.buildAssignment(row, now)).sort(compareRevokedLastThenDueAt);
  }

  private findUserAssignments(userId: string): Promise<AssignmentFactsRow[]> {
    return this.tenantPrisma.courseAssignment.findMany({
      where: { userId },
      select: buildAssignmentFactsSelect(userId),
    });
  }

  private buildAssignment(row: AssignmentFactsRow, now: Date): AssignmentsResponse {
    const facts = toAssignmentFacts(row);
    const { accessState, canViewMaterials, canTakeEvaluation, completedOnTime } =
      resolveAssignmentState(facts, now);
    const { courseVersion } = row;
    return {
      assignmentId: row.id.toString(),
      courseId: courseVersion.course.id,
      courseVersionId: courseVersion.id,
      title: courseVersion.course.title,
      status: row.status,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
      dueAt: facts.dueAt,
      progressPercentage: calculateProgressPercentage(
        row._count.moduleProgress,
        courseVersion._count.modules,
      ),
      accessState,
      canViewMaterials,
      canTakeEvaluation,
      completedOnTime,
    };
  }
}

function compareRevokedLastThenDueAt(a: AssignmentsResponse, b: AssignmentsResponse): number {
  const revokedOrder = Number(isRevoked(a)) - Number(isRevoked(b));
  return revokedOrder || compareDueDates(a.dueAt, b.dueAt);
}

function isRevoked({ accessState }: AssignmentsResponse): boolean {
  return accessState === 'revoked';
}
