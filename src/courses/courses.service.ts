import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AssignmentStatus, EntityType, Prisma, UserRole, UserStatus, VersionStatus } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { effectiveStatus, effectiveStatusFilter } from './course-status';
import { CreateCourseDto } from './dto/create-course.dto';
import { ListCoursesQueryDto } from './dto/list-courses-query.dto';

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

export interface CourseInstructorResponse {
  courseId: string;
  instructor: { id: string; name: string };
}

export interface CourseSummary {
  id: string;
  title: string;
  status: VersionStatus;
  instructor: { id: string; name: string; status: UserStatus } | null;
}

export interface CourseList {
  courses: CourseSummary[];
  total: number;
}

@Injectable()
export class CoursesService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async list({ status, hasInstructor, skip, take }: ListCoursesQueryDto): Promise<CourseList> {
    const where: Prisma.CourseWhereInput = {
      ...(status && effectiveStatusFilter(status)),
      ...(hasInstructor !== undefined && {
        instructorId: hasInstructor ? { not: null } : null,
      }),
    };
    const [courses, total] = await this.tenantPrisma.$transaction([
      this.tenantPrisma.course.findMany({
        where,
        select: {
          id: true,
          title: true,
          versions: { select: { status: true } },
          instructor: {
            select: { status: true, user: { select: { id: true, name: true } } },
          },
        },
        orderBy: { title: 'asc' },
        skip,
        take,
      }),
      this.tenantPrisma.course.count({ where }),
    ]);

    return {
      courses: courses.map(({ versions, instructor, ...course }) => ({
        ...course,
        status: effectiveStatus(versions),
        instructor: instructor && { ...instructor.user, status: instructor.status },
      })),
      total,
    };
  }

  async addInstructor(
    authorId: string,
    workspaceId: string,
    courseId: string,
    instructorRut: string,
  ): Promise<CourseInstructorResponse> {
    return this.tenantPrisma.$transaction(async (tx) => {
      const course = await tx.course.findUnique({
        where: { id: courseId },
        select: { id: true, title: true },
      });
      const instructor = await tx.user.findUnique({
        where: { rut: instructorRut },
        select: { id: true, name: true, email: true },
      });

      if (!course || !instructor) {
        throw new NotFoundException('El curso o instructor seleccionado no existe');
      }

      const relation = await tx.userWorkspace.findFirst({
        where: { userId: instructor.id, role: UserRole.instructor, status: UserStatus.active },
        select: { userId: true },
      });

      if (!relation) {
        throw new ForbiddenException('Solo se pueden agregar instructores del workspace a este cargo');
      }

      const { count } = await tx.course.updateMany({
        where: { id: courseId, instructorId: null },
        data: { instructorId: instructor.id },
      });

      if (count === 0) {
        throw new ConflictException('Ya hay un instructor en este curso');
      }

      await tx.auditEvent.create({
        data: {
          workspaceId,
          authorUserId: authorId,
          entityType: EntityType.course,
          entityId: course.id,
          description: `Usuario ${instructor.email} asignado como instructor del curso "${course.title}"`,
        },
      });

      return {
        courseId: course.id,
        instructor: { id: instructor.id, name: instructor.name },
      };
    });
  }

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
