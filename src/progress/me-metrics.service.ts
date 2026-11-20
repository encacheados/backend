import { Injectable } from '@nestjs/common';
import {
  AssignmentFactsRow,
  buildAssignmentFactsSelect,
  toAssignmentFacts,
} from '../assignments/assignment-facts';
import { countAssignments, resolveTrackingState } from '../assignments/assignment-state';
import { compareDueDates } from '../assignments/due-dates';
import { calculateProgressPercentage } from '../assignments/progress';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { CourseMetrics, MeMetricsResponse } from './me-metrics.response';

@Injectable()
export class MeMetricsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async summarizeForUser(userId: string): Promise<MeMetricsResponse> {
    const rows = await this.findUserAssignments(userId);
    const now = new Date();
    const courses = rows.map((row) => this.buildCourseMetrics(row, now));
    return {
      summary: countAssignments(courses.map(({ state }) => state)),
      courses: this.pickVisibleCourses(courses),
    };
  }

  private findUserAssignments(userId: string): Promise<AssignmentFactsRow[]> {
    return this.tenantPrisma.courseAssignment.findMany({
      where: { userId },
      select: buildAssignmentFactsSelect(userId),
    });
  }

  private buildCourseMetrics(row: AssignmentFactsRow, now: Date): CourseMetrics {
    const facts = toAssignmentFacts(row);
    const { courseVersion } = row;
    const completedModules = row._count.moduleProgress;
    const totalModules = courseVersion._count.modules;
    return {
      courseId: courseVersion.course.id,
      courseVersionId: courseVersion.id,
      assignmentId: row.id.toString(),
      title: courseVersion.course.title,
      state: resolveTrackingState(facts, now),
      completedModules,
      totalModules,
      progressPercentage: calculateProgressPercentage(completedModules, totalModules),
      dueAt: facts.dueAt,
    };
  }

  private pickVisibleCourses(courses: CourseMetrics[]): CourseMetrics[] {
    return courses
      .filter(({ state }) => state !== 'revoked')
      .sort((a, b) => compareDueDates(a.dueAt, b.dueAt));
  }
}
