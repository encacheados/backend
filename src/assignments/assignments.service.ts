import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AssignmentStatus, Course, EntityType, Prisma } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { NotFoundError } from 'rxjs';

const COURSE_ASSIGNMENT_SELECT = {
  id: true,
  courseVersion: true,
  status: true,
  startedAt: true,
  dueAt: true
} satisfies Prisma.CourseAssignmentSelect;

export type CourseAssignmentsResponse = {
    assignmentId: string,
    courseId: string,
    courseVersionId: string,
    title: string,
    status: AssignmentStatus,
    startedAt: Date | null,
    dueAt: Date | null,
    progressPercentage: number
}

export type CourseResponse = Pick<Course, 'title'>;

@Injectable()
export class AssignmentsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listForUser(
    workspaceId: string,
    currentUser: AuthenticatedUser,
  ): Promise<CourseAssignmentsResponse[]> {
    try {
      const courseAssignment = await this.tenantPrisma.courseAssignment.findMany({
        where: { workspaceId, userId: currentUser.id },
        select: COURSE_ASSIGNMENT_SELECT
      })
      if (!courseAssignment) {
        throw new NotFoundException("El usuario no tiene cursos asignados dentro de este workspace")
      }

      const assignmentData: CourseAssignmentsResponse[] = [];
      for(let assignment of courseAssignment) {
        const course = await this.tenantPrisma.course.findUnique({
          where: {id: assignment.courseVersion.courseId}
        })
        if (!course) continue

        assignmentData.push({
          assignmentId: assignment.id.toString(),
          courseId: course.id,
          courseVersionId: assignment.courseVersion.id,
          title: course.title,
          status: assignment.status,
          startedAt: assignment.startedAt,
          dueAt: assignment.dueAt,
          progressPercentage: 0          
        })
      }
      return assignmentData
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw this.duplicateTitle();
      }
      throw error;
    }
  }

  private duplicateTitle(): ConflictException {
    return new ConflictException('Ya existe un curso con ese título en el workspace');
  }
}
