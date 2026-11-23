import { AssignmentStatus } from '../generated/prisma/client';
import {
  AccessState,
  AssignmentCounters,
  AssignmentFacts,
  AssignmentState,
  CompletionFacts,
  TrackingState,
} from './assignment.types';
import { isPastDue } from './due-dates';

export function resolveAssignmentState(facts: AssignmentFacts, now: Date = new Date()): AssignmentState {
  const tracking = resolveTrackingState(facts, now);
  const accessState = resolveAccessState(tracking);
  return {
    tracking,
    accessState,
    canViewMaterials: accessState !== 'revoked',
    canTakeEvaluation: canTakeEvaluation(facts, accessState),
    completedOnTime: isCompletedOnTime(facts),
  };
}

export function resolveTrackingState(
  facts: Pick<AssignmentFacts, 'status' | 'dueAt' | 'hasEnablingTeam'>,
  now: Date = new Date(),
): TrackingState {
  const isRevoked = !facts.hasEnablingTeam;
  if (isRevoked) return 'revoked';
  if (isCompleted(facts)) return 'completed';
  if (isPastDue(facts.dueAt, now)) return 'overdue_incomplete';
  return 'active';
}

export function resolveAccessState(tracking: TrackingState): AccessState {
  if (tracking === 'revoked') return 'revoked';
  if (tracking === 'overdue_incomplete') return 'overdue_read_only';
  return 'active';
}

export function isCompletedOnTime(facts: CompletionFacts): boolean {
  return (
    isCompleted(facts) &&
    facts.completedAt !== null &&
    isWithinDeadline(facts.completedAt, facts.dueAt)
  );
}

export function canTakeEvaluation(facts: AssignmentFacts, accessState: AccessState): boolean {
  return accessState === 'active' && !isCompleted(facts) && hasAttemptsLeft(facts);
}

export function countAssignments(trackingStates: TrackingState[]): AssignmentCounters {
  const counted = trackingStates.filter((tracking) => tracking !== 'revoked');
  return {
    assigned: counted.length,
    completed: countTracking(counted, 'completed'),
    overdueIncomplete: countTracking(counted, 'overdue_incomplete'),
    active: countTracking(counted, 'active'),
  };
}

function isCompleted({ status }: Pick<AssignmentFacts, 'status'>): boolean {
  return status === AssignmentStatus.completed;
}

function isWithinDeadline(completedAt: Date, dueAt: Date | null): boolean {
  return dueAt === null || completedAt <= dueAt;
}

function hasAttemptsLeft({ attemptsUsed, maxAttempts }: AssignmentFacts): boolean {
  const isUnlimited = maxAttempts === null;
  return isUnlimited || attemptsUsed < maxAttempts;
}

function countTracking(trackingStates: TrackingState[], target: TrackingState): number {
  return trackingStates.filter((tracking) => tracking === target).length;
}
