import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { resolveEffectiveDueAt } from '../assignments/due-dates';
import { calculateProgressPercentage } from '../assignments/progress';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { buildEnablingTeamCoursesSelect, buildTeamAccessWhere } from '../team-courses/team-access';
import { CollaboratorCourse, CollaboratorCourseGroups } from './collaborator-course.response';
import { compareByDueAtAndTitle, pickCourseGroup, resolveBlockedReason } from './course-groups';

function buildAssignmentSelect(userId: string) {
  return {
    status: true,
    _count: {
      select: { moduleProgress: { where: { completedAt: { not: null } } }, attempts: true },
    },
    courseVersion: {
      select: {
        maxAttempts: true,
        _count: { select: { modules: true } },
        course: { select: { id: true, title: true } },
        ...buildEnablingTeamCoursesSelect(userId),
      },
    },
  } satisfies Prisma.CourseAssignmentSelect;
}

type AssignmentRow = Prisma.CourseAssignmentGetPayload<{
  select: ReturnType<typeof buildAssignmentSelect>;
}>;

@Injectable()
export class CollaboratorCoursesService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listGroupedByStatus(userId: string): Promise<CollaboratorCourseGroups> {
    const rows = await this.findAccessibleAssignments(userId);
    const now = new Date();
    const courses = rows.map((row) => this.buildCourse(row, now));
    return this.groupCourses(courses);
  }

  private findAccessibleAssignments(userId: string): Promise<AssignmentRow[]> {
    return this.tenantPrisma.courseAssignment.findMany({
      where: { userId, courseVersion: buildTeamAccessWhere(userId) },
      select: buildAssignmentSelect(userId),
    });
  }

  private buildCourse(
    { status, _count, courseVersion }: AssignmentRow,
    now: Date,
  ): CollaboratorCourse {
    const { course, teamCourses, maxAttempts } = courseVersion;
    const dueAt = resolveEffectiveDueAt(teamCourses.map((teamCourse) => teamCourse.dueAt));
    const standing = { status, dueAt, attemptsUsed: _count.attempts, maxAttempts };
    return {
      id: course.id,
      title: course.title,
      status,
      dueAt,
      progressPercentage: calculateProgressPercentage(
        _count.moduleProgress,
        courseVersion._count.modules,
      ),
      blockedReason: resolveBlockedReason(standing, now),
      teams: teamCourses.map(({ team }) => team),
    };
  }

  private groupCourses(courses: CollaboratorCourse[]): CollaboratorCourseGroups {
    const groups: CollaboratorCourseGroups = { completed: [], inProgress: [], blocked: [] };
    for (const course of [...courses].sort(compareByDueAtAndTitle)) {
      groups[pickCourseGroup(course.status, course.blockedReason)].push(course);
    }
    return groups;
  }
}
