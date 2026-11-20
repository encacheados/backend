import { AssignmentStatus } from '../generated/prisma/client';
import { isPastDue } from '../assignments/due-dates';
import { BlockedReason, CourseGroup, CourseStanding } from './collaborator-courses.types';

export function resolveBlockedReason(standing: CourseStanding, now: Date): BlockedReason | null {
  if (isCompleted(standing.status)) return null;
  if (isPastDue(standing.dueAt, now)) return 'past_due';
  if (hasExhaustedAttempts(standing)) return 'attempts_exhausted';
  return null;
}

export function pickCourseGroup(
  status: AssignmentStatus,
  blockedReason: BlockedReason | null,
): CourseGroup {
  if (isCompleted(status)) return 'completed';
  if (blockedReason) return 'blocked';
  return 'inProgress';
}

export function compareByDueAtAndTitle(
  a: { dueAt: Date | null; title: string },
  b: { dueAt: Date | null; title: string },
): number {
  return compareDueAt(a.dueAt, b.dueAt) || a.title.localeCompare(b.title);
}

function isCompleted(status: AssignmentStatus): boolean {
  return status === AssignmentStatus.completed;
}

function hasExhaustedAttempts({ attemptsUsed, maxAttempts }: CourseStanding): boolean {
  return maxAttempts !== null && attemptsUsed >= maxAttempts;
}

function compareDueAt(a: Date | null, b: Date | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.getTime() - b.getTime();
}
