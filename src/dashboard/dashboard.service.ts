import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { buildAssignmentKey } from '../assignments/assignment-keys';
import { AssignmentOutcome, TeamCourseWindow } from '../assignments/assignment.types';
import { buildPersonDueAssignments, compliancePercentage } from '../assignments/compliance';
import { Prisma, VersionStatus } from '../generated/prisma/client';
import { DeadlinesQueryDto } from './dto/deadlines-query.dto';
import { DeadlineEvent, DeadlineList, SummaryResponse } from './dashboard.response';
import { DeadlineRange, TeamCourseDue } from './dashboard.types';

const OUTCOME_SELECT = {
  userId: true,
  courseVersionId: true,
  status: true,
  completedAt: true,
  courseVersion: { select: { courseId: true } },
} satisfies Prisma.CourseAssignmentSelect;

const TEAM_COURSE_WINDOW_SELECT = {
  courseVersionId: true,
  dueAt: true,
  courseVersion: { select: { courseId: true } },
  team: { select: { members: { where: { leftAt: null }, select: { userId: true } } } },
} satisfies Prisma.TeamCourseSelect;

type OutcomeRow = Prisma.CourseAssignmentGetPayload<{ select: typeof OUTCOME_SELECT }>;
type TeamCourseWindowRow = Prisma.TeamCourseGetPayload<{
  select: typeof TEAM_COURSE_WINDOW_SELECT;
}>;

@Injectable()
export class DashboardService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async getDeadlines(query: DeadlinesQueryDto): Promise<DeadlineList> {
    const range = this.parseRange(query);
    const teamCourses = await this.findTeamCoursesDue(range);
    const assignedKeys = await this.findAssignedKeys(teamCourses);
    return { events: teamCourses.map((teamCourse) => this.buildEvent(teamCourse, assignedKeys)) };
  }

  private parseRange({ from, to }: DeadlinesQueryDto): DeadlineRange {
    const range = { start: new Date(from), end: new Date(to) };
    if (range.start >= range.end) {
      throw new BadRequestException('from debe ser anterior a to');
    }
    return range;
  }

  private async findTeamCoursesDue({ start, end }: DeadlineRange): Promise<TeamCourseDue[]> {
    const teamCourses = await this.tenantPrisma.teamCourse.findMany({
      where: { dueAt: { gte: start, lt: end } },
      select: {
        dueAt: true,
        team: {
          select: {
            id: true,
            name: true,
            members: { where: { leftAt: null }, select: { userId: true } },
          },
        },
        courseVersion: { select: { course: { select: { id: true, title: true } } } },
      },
      orderBy: [
        { dueAt: 'asc' },
        { courseVersion: { course: { title: 'asc' } } },
        { team: { name: 'asc' } },
      ],
    });
    return teamCourses.filter(hasDueAt);
  }

  private async findAssignedKeys(teamCourses: TeamCourseDue[]): Promise<Set<string>> {
    const assignments = await this.tenantPrisma.courseAssignment.findMany({
      where: {
        userId: { in: teamCourses.flatMap(({ team }) => team.members.map(({ userId }) => userId)) },
        courseVersion: {
          courseId: { in: teamCourses.map(({ courseVersion }) => courseVersion.course.id) },
        },
      },
      select: { userId: true, courseVersion: { select: { courseId: true } } },
    });
    return new Set(
      assignments.map(({ userId, courseVersion }) =>
        buildAssignmentKey(userId, courseVersion.courseId),
      ),
    );
  }

  private buildEvent(
    { dueAt, team, courseVersion }: TeamCourseDue,
    assignedKeys: Set<string>,
  ): DeadlineEvent {
    const { id: courseId, title: courseName } = courseVersion.course;
    const key = `${courseId}:${team.id}:${dueAt.toISOString()}`;
    const hasCourse = ({ userId }: { userId: string }) =>
      assignedKeys.has(buildAssignmentKey(userId, courseId));
    return {
      id: Buffer.from(key).toString('base64url'),
      courseId,
      courseName,
      teamId: team.id,
      teamName: team.name,
      dueAt,
      assignmentCount: team.members.filter(hasCourse).length,
    };
  }

  async getSummary(): Promise<SummaryResponse> {
    const [activeCourses, draftCourses, assignments, teamCourses] =
      await this.tenantPrisma.$transaction(
        [
          this.tenantPrisma.course.count({
            where: { versions: { some: { status: VersionStatus.published } } },
          }),
          this.tenantPrisma.course.count({
            where: { versions: { some: { status: VersionStatus.draft } } },
          }),
          this.tenantPrisma.courseAssignment.findMany({ select: OUTCOME_SELECT }),
          this.tenantPrisma.teamCourse.findMany({ select: TEAM_COURSE_WINDOW_SELECT }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );

    const outcomes = assignments.map(toOutcome);
    const dueAssignments = buildPersonDueAssignments(
      outcomes,
      teamCourses.map(toTeamCourseWindow),
      new Date(),
    );
    return {
      activeCourses,
      draftCourses,
      enrolledPeople: countPeople(outcomes),
      compliancePercentage: compliancePercentage(dueAssignments),
    };
  }

}

function hasDueAt<T extends { dueAt: Date | null }>(
  teamCourse: T,
): teamCourse is T & { dueAt: Date } {
  return teamCourse.dueAt !== null;
}

function toOutcome({ courseVersion, ...assignment }: OutcomeRow): AssignmentOutcome {
  return { ...assignment, courseId: courseVersion.courseId };
}

function toTeamCourseWindow({
  courseVersionId,
  dueAt,
  courseVersion,
  team,
}: TeamCourseWindowRow): TeamCourseWindow {
  return {
    courseId: courseVersion.courseId,
    courseVersionId,
    dueAt,
    memberIds: team.members.map(({ userId }) => userId),
  };
}

function countPeople(outcomes: AssignmentOutcome[]): number {
  return new Set(outcomes.map(({ userId }) => userId)).size;
}
