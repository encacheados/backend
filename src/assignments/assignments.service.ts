import { Injectable } from '@nestjs/common';
import { AssignmentStatus, Prisma } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';

const COURSE_ASSIGNMENT_SELECT = {
  id: true,
  status: true,
  startedAt: true,
  dueAt: true,
  _count: {
    select: { moduleProgress: { where: { completedAt: { not: null } } } },
  },
  courseVersion: {
    select: {
      id: true,
      course: {
        select: {
          id: true,
          title: true
        }
      },
      _count: {select: {modules: true}}
    }
  },
} satisfies Prisma.CourseAssignmentSelect;

export type AssignmentsResponse = {
    assignmentId: string,
    courseId: string,
    courseVersionId: string,
    title: string,
    status: AssignmentStatus,
    startedAt: Date | null,
    dueAt: Date | null,
    progressPercentage: number
}

@Injectable()
export class AssignmentsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listForUser(
    userId: string,
  ): Promise<AssignmentsResponse[]> {
    
    const assignments = await this.tenantPrisma.courseAssignment.findMany({
      where: { userId },
      select: COURSE_ASSIGNMENT_SELECT,
      orderBy: [{ dueAt: {sort: 'asc', nulls: 'last'}}]
    });

    return assignments.map(({ id, courseVersion, _count, ...assignment }) => {
      const totalModules = courseVersion._count.modules;
      return {
        assignmentId: id.toString(),
        courseId: courseVersion.course.id,
        courseVersionId: courseVersion.id,
        title: courseVersion.course.title,
        ...assignment,
        progressPercentage:
          totalModules === 0 ? 0 : Math.round((_count.moduleProgress / totalModules) * 100),
      };
    });
  }
}
