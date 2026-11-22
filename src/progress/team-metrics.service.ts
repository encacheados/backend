import { Injectable, NotFoundException } from '@nestjs/common';
import { resolveTrackingState } from '../assignments/assignment-state';
import { resolveEffectiveDueAt } from '../assignments/due-dates';
import { Prisma } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { buildActiveCollaboratorWhere } from '../teams/team-members';
import { TeamMetricsResponse } from './me-metrics.response';
import { TeamAssignmentRecord, TeamMetricsCourse, TeamMetricsMember } from './progress.types';
import { buildTeamMetrics } from './team-metrics';

const TEAM_SELECT = {
  id: true,
  name: true,
  members: {
    where: buildActiveCollaboratorWhere(),
    select: {
      membership: {
        select: { status: true, user: { select: { id: true, name: true } } },
      },
    },
    orderBy: [{ membership: { user: { name: 'asc' } } }, { userId: 'asc' }],
  },
  courses: {
    select: {
      dueAt: true,
      courseVersion: {
        select: { courseId: true, course: { select: { title: true } } },
      },
    },
  },
} satisfies Prisma.TeamSelect;

type TeamRow = Prisma.TeamGetPayload<{ select: typeof TEAM_SELECT }>;

const ASSIGNMENT_SELECT = {
  userId: true,
  status: true,
  _count: {
    select: { moduleProgress: { where: { completedAt: { not: null } } } },
  },
  courseVersion: {
    select: { courseId: true, _count: { select: { modules: true } } },
  },
} satisfies Prisma.CourseAssignmentSelect;

type AssignmentRow = Prisma.CourseAssignmentGetPayload<{
  select: typeof ASSIGNMENT_SELECT;
}>;

@Injectable()
export class TeamMetricsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async summarize(teamId: string): Promise<TeamMetricsResponse> {
    const team = await this.findTeam(teamId);
    const members = this.toMembers(team);
    const courses = this.toCourses(team);
    const assignments = await this.findAssignments(members, courses);
    const records = this.buildRecords(team, assignments, new Date());
    return {
      team: { id: team.id, name: team.name },
      ...buildTeamMetrics(members, courses, records),
    };
  }

  private async findTeam(teamId: string): Promise<TeamRow> {
    const team = await this.tenantPrisma.team.findUnique({
      where: { id: teamId },
      select: TEAM_SELECT,
    });
    if (!team) {
      throw new NotFoundException(`No existe un equipo con id ${teamId} en este workspace`);
    }
    return team;
  }

  private toMembers({ members }: TeamRow): TeamMetricsMember[] {
    return members.map(({ membership }) => ({
      ...membership.user,
      status: membership.status,
    }));
  }

  private toCourses({ courses }: TeamRow): TeamMetricsCourse[] {
    const byCourse = new Map(
      courses.map(({ courseVersion }) => [
        courseVersion.courseId,
        { courseId: courseVersion.courseId, title: courseVersion.course.title },
      ]),
    );
    return [...byCourse.values()].sort((a, b) => a.title.localeCompare(b.title));
  }

  private findAssignments(
    members: TeamMetricsMember[],
    courses: TeamMetricsCourse[],
  ): Promise<AssignmentRow[]> {
    return this.tenantPrisma.courseAssignment.findMany({
      where: {
        userId: { in: members.map(({ id }) => id) },
        courseVersion: {
          courseId: { in: courses.map(({ courseId }) => courseId) },
        },
      },
      select: ASSIGNMENT_SELECT,
    });
  }

  private buildRecords(
    team: TeamRow,
    assignments: AssignmentRow[],
    now: Date,
  ): TeamAssignmentRecord[] {
    const dueDates = this.indexDueDates(team);
    return assignments.map(({ userId, status, _count, courseVersion }) => ({
      userId,
      courseId: courseVersion.courseId,
      state: resolveTrackingState(
        {
          status,
          dueAt: resolveEffectiveDueAt(dueDates.get(courseVersion.courseId) ?? []),
          hasEnablingTeam: true,
        },
        now,
      ),
      completedModules: _count.moduleProgress,
      totalModules: courseVersion._count.modules,
    }));
  }

  private indexDueDates({ courses }: TeamRow): Map<string, (Date | null)[]> {
    const dueDates = new Map<string, (Date | null)[]>();
    for (const { dueAt, courseVersion } of courses) {
      dueDates.set(courseVersion.courseId, [
        ...(dueDates.get(courseVersion.courseId) ?? []),
        dueAt,
      ]);
    }
    return dueDates;
  }
}
