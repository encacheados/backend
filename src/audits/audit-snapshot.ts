import { AssignmentStatus } from '../generated/prisma/client';
import { isCompletedOnTime } from '../assignments/assignment-state';
import { isPastDue } from '../assignments/due-dates';
import {
  AuditSnapshot,
  MemberAssignment,
  SnapshotAssignment,
  SnapshotTeam,
  TargetCounts,
} from './audits.types';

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

export function collectMemberIds(teams: SnapshotTeam[]): string[] {
  return [...new Set(teams.flatMap(({ memberIds }) => memberIds))];
}

export function buildSnapshot(
  teams: SnapshotTeam[],
  assignments: Map<string, MemberAssignment>,
  capturedAt: Date,
): AuditSnapshot {
  const teamAssignments = teams.map((team) => findTeamAssignments(team, assignments));
  const countedMembers = new Set(teamAssignments.flat().map(({ userId }) => userId));
  return {
    capturedAt,
    uniqueMemberCount: countedMembers.size,
    teams: teams.map((team, i) => ({
      team,
      counts: buildTargetCounts(teamAssignments[i], team.dueAt, capturedAt),
    })),
  };
}

function findTeamAssignments(
  team: SnapshotTeam,
  assignments: Map<string, MemberAssignment>,
): MemberAssignment[] {
  return team.memberIds
    .map((userId) => assignments.get(userId))
    .filter((assignment): assignment is MemberAssignment => assignment !== undefined);
}
