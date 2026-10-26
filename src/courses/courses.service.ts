import { ConflictException, Injectable } from '@nestjs/common';
import { Course, EntityType, Prisma } from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { CreateCourseDto } from './dto/create-course.dto';

const COURSE_SELECT = {
  id: true,
  title: true,
  workspaceId: true,
} satisfies Prisma.CourseSelect;

export type CourseResponse = Pick<Course, 'title'>;

@Injectable()
export class CoursesService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async create(
    workspaceId: string,
    authorId: string,
    { title }: CreateCourseDto,
  ): Promise<CourseResponse> {
    try {
      return await this.tenantPrisma.$transaction(async (tx) => {
        const course = await tx.course.create({
          data: { title, workspaceId },
          select: COURSE_SELECT,
        });
        await tx.auditEvent.create({
          data: {
            workspaceId,
            authorUserId: authorId,
            entityType: EntityType.course,
            entityId: course.id,
            description: `Curso "${course.title}" creado`,
          },
        });
        return {title: course.title};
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
