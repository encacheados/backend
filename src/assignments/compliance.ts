import { AssignmentStatus } from '../generated/prisma/client';

export interface DueAssignment {
  status: AssignmentStatus;
  completedAt: Date | null;
  dueAt: Date | null;
}

export function compliancePercentage(dueAssignments: DueAssignment[]): number | null {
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
