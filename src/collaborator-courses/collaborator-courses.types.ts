import { AssignmentStatus } from '../generated/prisma/client';

export const BLOCKED_REASONS = ['past_due', 'attempts_exhausted'] as const;

export type BlockedReason = (typeof BLOCKED_REASONS)[number];

export type CourseGroup = 'completed' | 'inProgress' | 'blocked';

export interface CourseStanding {
  status: AssignmentStatus;
  dueAt: Date | null;
  attemptsUsed: number;
  maxAttempts: number | null;
}
