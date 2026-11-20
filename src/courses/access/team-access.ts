import { Prisma } from '../../generated/prisma/client';

export function buildActiveMemberTeamWhere(userId: string): Prisma.TeamWhereInput {
  return { members: { some: { userId, leftAt: null } } };
}

export function buildTeamAccessWhere(userId: string): Prisma.CourseVersionWhereInput {
  return { teamCourses: { some: { team: buildActiveMemberTeamWhere(userId) } } };
}

export function buildEnablingTeamCoursesSelect(userId: string) {
  return {
    teamCourses: {
      where: { team: buildActiveMemberTeamWhere(userId) },
      select: { dueAt: true, team: { select: { id: true, name: true } } },
      orderBy: { team: { name: 'asc' } },
    },
  } satisfies Prisma.CourseVersionSelect;
}
