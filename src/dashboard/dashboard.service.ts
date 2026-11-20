import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { buildAssignmentKey } from '../assignments/assignment-keys';
import { compliancePercentage } from '../assignments/compliance';
import { Prisma, VersionStatus } from '../generated/prisma/client';
import { DeadlinesQueryDto } from './dto/deadlines-query.dto';
import { DeadlineEvent, DeadlineList, SummaryResponse } from './dashboard.response';
import { DeadlineRange, TeamCourseDue } from './dashboard.types';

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
    const [activeCourses, draftCourses, enrolledPeople, dueAssignments] =
      await this.tenantPrisma.$transaction(
        [
          this.tenantPrisma.course.count({
            where: { versions: { some: { status: VersionStatus.published } } },
          }),
          this.tenantPrisma.course.count({
            where: { versions: { some: { status: VersionStatus.draft } } },
          }),
          this.tenantPrisma.courseAssignment.findMany({
            distinct: ['userId'],
            select: { userId: true },
          }),
          this.tenantPrisma.courseAssignment.findMany({
            where: { dueAt: { lt: new Date() } },
            select: { status: true, completedAt: true, dueAt: true },
          }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );

    return {
      activeCourses,
      draftCourses,
      enrolledPeople: enrolledPeople.length,
      compliancePercentage: compliancePercentage(dueAssignments),
    };
  }
}

function hasDueAt<T extends { dueAt: Date | null }>(
  teamCourse: T,
): teamCourse is T & { dueAt: Date } {
  return teamCourse.dueAt !== null;
}
