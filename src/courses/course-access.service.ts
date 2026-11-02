import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AssignmentStatus, Prisma, UserRole, VersionStatus } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { effectiveStatus } from './course-status';

const VERSION_SELECT = {
  id: true,
  status: true,
  passingScore: true,
  maxAttempts: true,
} satisfies Prisma.CourseVersionSelect;

export type CourseVersionData = Prisma.CourseVersionGetPayload<{ select: typeof VERSION_SELECT }>;

export const NO_DRAFT_MESSAGE = 'El curso ya está publicado y no se puede editar';

export interface ReadableCourse {
  course: {
    id: string;
    title: string;
    description: string | null;
    updatedAt: Date;
    status: VersionStatus;
    instructor: { id: string; name: string } | null;
  };
  version: CourseVersionData;
  isEditor: boolean;
}

@Injectable()
export class CourseAccessService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async findDraft(workspaceId: string, courseId: string): Promise<CourseVersionData> {
    const draft = await this.tenantPrisma.courseVersion.findFirst({
      where: { courseId, status: VersionStatus.draft, course: { workspaceId } },
      select: VERSION_SELECT,
    });
    if (!draft) {
      throw new ConflictException(NO_DRAFT_MESSAGE);
    }
    return draft;
  }

  async resolveReadable(courseId: string, userId: string, role: UserRole): Promise<ReadableCourse> {
    const found = await this.tenantPrisma.course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        title: true,
        description: true,
        updatedAt: true,
        instructorId: true,
        instructor: { select: { user: { select: { id: true, name: true } } } },
        versions: { select: VERSION_SELECT },
      },
    });
    if (!found) {
      throw new NotFoundException(`No existe un curso con id ${courseId} en este workspace`);
    }

    const { versions, instructor, instructorId, ...course } = found;
    const readable = (version: CourseVersionData | undefined, isEditor: boolean) => {
      if (!version) {
        throw new NotFoundException('El curso no tiene una versión disponible');
      }
      return {
        course: { ...course, status: effectiveStatus(versions), instructor: instructor?.user ?? null },
        version,
        isEditor,
      };
    };

    if (role === UserRole.instructor && instructorId === userId) {
      const byStatus = (status: VersionStatus) => versions.find((v) => v.status === status);
      return readable(byStatus(VersionStatus.draft) ?? byStatus(VersionStatus.published), true);
    }

    if (role === UserRole.collaborator) {
      const assignment = await this.tenantPrisma.courseAssignment.findFirst({
        where: { userId, status: { not: AssignmentStatus.expired }, courseVersion: { courseId } },
        orderBy: { assignedAt: 'desc' },
        select: { courseVersionId: true },
      });
      if (assignment) {
        return readable(
          versions.find((v) => v.id === assignment.courseVersionId),
          false,
        );
      }
    }

    throw new ForbiddenException('No tienes acceso a este curso');
  }
}
