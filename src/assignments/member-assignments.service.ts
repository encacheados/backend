import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { buildEnablingTeamCoursesSelect, buildTeamAccessWhere } from '../team-courses/team-access';
import { AssignmentsResponse } from './assignment.response';
import { compareDueDates, resolveEffectiveDueAt } from './due-dates';
import { calculateProgressPercentage } from './progress';

function buildAssignmentSelect(userId: string) {
  return {
    id: true,
    status: true,
    startedAt: true,
    _count: { select: { moduleProgress: { where: { completedAt: { not: null } } } } },
    courseVersion: {
      select: {
        id: true,
        course: { select: { id: true, title: true } },
        _count: { select: { modules: true } },
        ...buildEnablingTeamCoursesSelect(userId),
      },
    },
  } satisfies Prisma.CourseAssignmentSelect;
}

type AssignmentRow = Prisma.CourseAssignmentGetPayload<{
  select: ReturnType<typeof buildAssignmentSelect>;
}>;

@Injectable()
export class MemberAssignmentsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listForUser(userId: string): Promise<AssignmentsResponse[]> {
    const rows = await this.findAccessibleAssignments(userId);
    return rows.map((row) => this.buildAssignment(row)).sort(compareByDueAt);
  }

  private findAccessibleAssignments(userId: string): Promise<AssignmentRow[]> {
    return this.tenantPrisma.courseAssignment.findMany({
      where: { userId, courseVersion: buildTeamAccessWhere(userId) },
      select: buildAssignmentSelect(userId),
    });
  }

  private buildAssignment({
    id,
    status,
    startedAt,
    _count,
    courseVersion,
  }: AssignmentRow): AssignmentsResponse {
    return {
      assignmentId: id.toString(),
      courseId: courseVersion.course.id,
      courseVersionId: courseVersion.id,
      title: courseVersion.course.title,
      status,
      startedAt,
      dueAt: resolveEffectiveDueAt(courseVersion.teamCourses.map(({ dueAt }) => dueAt)),
      progressPercentage: calculateProgressPercentage(
        _count.moduleProgress,
        courseVersion._count.modules,
      ),
    };
  }
}

function compareByDueAt(a: AssignmentsResponse, b: AssignmentsResponse): number {
  return compareDueDates(a.dueAt, b.dueAt);
}
