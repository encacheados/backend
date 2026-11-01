import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { AssignmentStatus, EntityType, Prisma, UserRole, VersionStatus } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { effectiveStatus } from './course-status';
import { CreateCourseDto } from './dto/create-course.dto';

const COURSE_SELECT = {
  id: true,
  title: true,
  workspaceId: true,
} satisfies Prisma.CourseSelect;

export interface CourseResponse {
  title: string,
  id: string
};

export interface MyCourse {
  id: string;
  title: string;
  status: VersionStatus;
}

export interface MyCourseList {
  courses: MyCourse[];
}

@Injectable()
export class CoursesService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listForMember(userId: string, role: UserRole): Promise<MyCourseList> {
    const courses = await this.tenantPrisma.course.findMany({
      where: this.memberCoursesFilter(userId, role),
      select: { id: true, title: true, versions: { select: { status: true } } },
      orderBy: { title: 'asc' },
    });

    return {
      courses: courses.map(({ versions, ...course }) => ({
        ...course,
        status: effectiveStatus(versions),
      })),
    };
  }

  private memberCoursesFilter(userId: string, role: UserRole): Prisma.CourseWhereInput {
    switch (role) {
      case UserRole.instructor:
        return { instructorId: userId };
      case UserRole.collaborator:
        return {
          versions: {
            some: {
              assignments: { some: { userId, status: { not: AssignmentStatus.expired } } },
            },
          },
        };
      default:
        throw new ForbiddenException('Solo colaboradores e instructores tienen cursos propios');
    }
  }

  async create(
    workspaceId: string,
    authorId: string,
    { title, passingScore, maxAttempts }: CreateCourseDto,
  ): Promise<CourseResponse> {
    try {
      return await this.tenantPrisma.$transaction(async (tx) => {
        const course = await tx.course.create({
          data: { title, workspaceId },
          select: COURSE_SELECT,
        });
        const version = await tx.courseVersion.create({
          data: {
            courseId: course.id,
            status: VersionStatus.draft,
            passingScore,
            maxAttempts,
          },
          select: { versionNumber: true },
        });
        const audit = {
          workspaceId,
          authorUserId: authorId,
          entityType: EntityType.course,
          entityId: course.id,
        };
        await tx.auditEvent.createMany({
          data: [
            { ...audit, description: `Curso "${course.title}" creado` },
            {
              ...audit,
              description: `Versión ${version.versionNumber} del curso "${course.title}" creada en borrador`,
            },
          ],
        });
        return {title: course.title, id: course.id};
      });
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
