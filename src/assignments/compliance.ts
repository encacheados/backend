import { AssignmentStatus } from '../generated/prisma/client';
import { buildAssignmentKey } from './assignment-keys';
import { AssignmentOutcome, TeamCourseWindow } from './assignment.types';
import { isPastDue, resolveEffectiveDueAt } from './due-dates';

export interface DueAssignment {
  status: AssignmentStatus;
  completedAt: Date | null;
  dueAt: Date | null;
}

export function compliancePercentage(dueAssignments: DueAssignment[]): number | null {
  if (dueAssignments.length === 0) return null;

  const completedOnTime = dueAssignments.filter(isCompletedOnTime).length;
  return Math.round((completedOnTime / dueAssignments.length) * 100);
}

export function buildTeamDueAssignments(
  teamCourses: TeamCourseWindow[],
  outcomes: AssignmentOutcome[],
): DueAssignment[] {
  const outcomesByCourse = indexOutcomesByCourse(outcomes);
  return teamCourses.flatMap((teamCourse) =>
    collectMemberDueAssignments(teamCourse, outcomesByCourse),
  );
}

export function buildPersonDueAssignments(
  outcomes: AssignmentOutcome[],
  teamCourses: TeamCourseWindow[],
  now: Date,
): DueAssignment[] {
  const dueDatesByMember = indexMemberDueDates(teamCourses);
  return outcomes
    .map((outcome) => {
      const key = buildAssignmentKey(outcome.userId, outcome.courseVersionId);
      return toDueAssignment(outcome, resolveEffectiveDueAt(dueDatesByMember.get(key) ?? []));
    })
    .filter(({ dueAt }) => isPastDue(dueAt, now));
}

function isCompletedOnTime({ status, completedAt, dueAt }: DueAssignment): boolean {
  return (
    status === AssignmentStatus.completed &&
    completedAt !== null &&
    dueAt !== null &&
    completedAt <= dueAt
  );
}

function collectMemberDueAssignments(
  { courseId, dueAt, memberIds }: TeamCourseWindow,
  outcomesByCourse: Map<string, AssignmentOutcome>,
): DueAssignment[] {
  return memberIds
    .map((userId) => outcomesByCourse.get(buildAssignmentKey(userId, courseId)))
    .filter(isDefined)
    .map((outcome) => toDueAssignment(outcome, dueAt));
}

function indexOutcomesByCourse(outcomes: AssignmentOutcome[]): Map<string, AssignmentOutcome> {
  return new Map(
    outcomes.map((outcome) => [buildAssignmentKey(outcome.userId, outcome.courseId), outcome]),
  );
}

function indexMemberDueDates(teamCourses: TeamCourseWindow[]): Map<string, (Date | null)[]> {
  const dueDates = new Map<string, (Date | null)[]>();
  for (const { courseVersionId, dueAt, memberIds } of teamCourses) {
    for (const userId of memberIds) {
      const key = buildAssignmentKey(userId, courseVersionId);
      dueDates.set(key, [...(dueDates.get(key) ?? []), dueAt]);
    }
  }
  return dueDates;
}

function toDueAssignment(
  { status, completedAt }: AssignmentOutcome,
  dueAt: Date | null,
): DueAssignment {
  return { status, completedAt, dueAt };
}

function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined;
}
