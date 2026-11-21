import { buildAssignmentKey } from './assignment-keys';
import { AssignableTeam, AssignableTeamsByCourse } from './assignment.response';
import {
  AssignableTeamsContext,
  AssignableTeamsSource,
  PublishedCourse,
  TeamCourseDeadline,
  TeamWithCollaborators,
} from './assignment.types';
import { hasMinimumNotice } from './due-dates';

export function buildAssignableTeams(source: AssignableTeamsSource): AssignableTeamsByCourse {
  const context: AssignableTeamsContext = {
    ...source,
    deadlines: indexDeadlines(source.teamCourses),
  };
  return Object.fromEntries(
    source.courses.map((course) => [course.courseId, listAssignableTeams(context, course)]),
  );
}

function listAssignableTeams(
  context: AssignableTeamsContext,
  course: PublishedCourse,
): AssignableTeam[] {
  return context.teams
    .map((team) => buildCandidate(context, course, team))
    .filter((candidate) => isAssignable(candidate, context.now));
}

function buildCandidate(
  context: AssignableTeamsContext,
  course: PublishedCourse,
  team: TeamWithCollaborators,
): AssignableTeam {
  const key = buildTeamCourseKey(team.id, course.versionId);
  return {
    teamId: team.id,
    name: team.name,
    pendingMembersCount: countPendingMembers(context.assignedKeys, team, course.courseId),
    hasCourse: context.deadlines.has(key),
    dueAt: context.deadlines.get(key) ?? null,
  };
}

function isAssignable(candidate: AssignableTeam, now: Date): boolean {
  if (!candidate.hasCourse) return true;
  return hasPendingMembers(candidate) && hasMinimumNotice(candidate.dueAt, now);
}

function hasPendingMembers({ pendingMembersCount }: AssignableTeam): boolean {
  return pendingMembersCount > 0;
}

function countPendingMembers(
  assignedKeys: Set<string>,
  team: TeamWithCollaborators,
  courseId: string,
): number {
  const isPending = (userId: string) => !assignedKeys.has(buildAssignmentKey(userId, courseId));
  return team.memberIds.filter(isPending).length;
}

function indexDeadlines(teamCourses: TeamCourseDeadline[]): Map<string, Date | null> {
  return new Map(
    teamCourses.map(({ teamId, courseVersionId, dueAt }) => [
      buildTeamCourseKey(teamId, courseVersionId),
      dueAt,
    ]),
  );
}

function buildTeamCourseKey(teamId: string, courseVersionId: string): string {
  return `${teamId}|${courseVersionId}`;
}
