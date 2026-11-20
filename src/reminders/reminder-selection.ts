import { resolveTrackingState } from '../assignments/assignment-state';
import { AssignmentFacts } from '../assignments/assignment.types';
import { ReminderKind } from '../generated/prisma/client';

const MS_PER_DAY = 24 * 3_600_000;
const FIRST_NOTICE_DAYS = 7;
const LAST_NOTICE_DAYS = 1;

export function pickReminderKind(
  facts: AssignmentFacts,
  userActive: boolean,
  now: Date = new Date(),
): ReminderKind | null {
  const tracking = resolveTrackingState(facts, now);
  const { dueAt } = facts;
  const skip = !userActive || tracking === 'revoked' || tracking === 'completed' || dueAt === null;
  if (skip) return null;
  if (tracking === 'overdue_incomplete') return ReminderKind.overdue;
  return pickUpcomingKind(daysUntil(dueAt, now));
}

function pickUpcomingKind(daysLeft: number): ReminderKind | null {
  if (daysLeft <= LAST_NOTICE_DAYS) return ReminderKind.due_in_1_day;
  if (daysLeft <= FIRST_NOTICE_DAYS) return ReminderKind.due_in_7_days;
  return null;
}

function daysUntil(dueAt: Date, now: Date): number {
  return (dueAt.getTime() - now.getTime()) / MS_PER_DAY;
}
