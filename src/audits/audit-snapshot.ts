import { AssignmentStatus } from '../generated/prisma/client';
import { isCompletedOnTime } from '../assignments/assignment-state';
import { isPastDue } from '../assignments/due-dates';

export interface SnapshotAssignment {
  status: AssignmentStatus;
  completedAt: Date | null;
}

export interface TargetCounts {
  assigned: number;
  completedOnTime: number;
  completedLate: number;
  overdueIncomplete: number;
  inProgress: number;
}

export function buildTargetCounts(
  assignments: SnapshotAssignment[],
  dueAt: Date | null,
  now: Date,
): TargetCounts {
  const completed = assignments.filter(({ status }) => status === AssignmentStatus.completed);
  const completedOnTime = completed.filter((assignment) =>
    isCompletedOnTime({ ...assignment, dueAt }),
  ).length;
  const pending = assignments.length - completed.length;
  const overdueIncomplete = isPastDue(dueAt, now) ? pending : 0;
  return {
    assigned: assignments.length,
    completedOnTime,
    completedLate: completed.length - completedOnTime,
    overdueIncomplete,
    inProgress: pending - overdueIncomplete,
  };
}
