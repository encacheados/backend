import { Prisma } from '../generated/prisma/client';
import { buildEnablingTeamCoursesSelect } from '../team-courses/team-access';
import { AssignmentFacts } from './assignment.types';
import { resolveEffectiveDueAt } from './due-dates';

export function buildAssignmentFactsSelect(userId: string) {
  return {
    id: true,
    status: true,
    startedAt: true,
    completedAt: true,
    _count: {
      select: { attempts: true, moduleProgress: { where: { completedAt: { not: null } } } },
    },
    courseVersion: {
      select: {
        id: true,
        maxAttempts: true,
        _count: { select: { modules: true } },
        course: { select: { id: true, title: true } },
        ...buildEnablingTeamCoursesSelect(userId),
      },
    },
  } satisfies Prisma.CourseAssignmentSelect;
}

export type AssignmentFactsRow = Prisma.CourseAssignmentGetPayload<{
  select: ReturnType<typeof buildAssignmentFactsSelect>;
}>;

export function toAssignmentFacts({
  status,
  completedAt,
  _count,
  courseVersion,
}: AssignmentFactsRow): AssignmentFacts {
  const { teamCourses, maxAttempts } = courseVersion;
  return {
    status,
    completedAt,
    dueAt: resolveEffectiveDueAt(teamCourses.map(({ dueAt }) => dueAt)),
    hasEnablingTeam: teamCourses.length > 0,
    attemptsUsed: _count.attempts,
    maxAttempts,
  };
}
