import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AssignmentStatus, Prisma, UserRole, VersionStatus } from '../../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../../prisma/tenant-prisma';
import { effectiveStatus } from './course-status';

const VERSION_SELECT = {
  id: true,
  status: true,
  passingScore: true,
  maxAttempts: true,
} satisfies Prisma.CourseVersionSelect;

export type CourseVersionData = Prisma.CourseVersionGetPayload<{ select: typeof VERSION_SELECT }>;

const COURSE_SELECT = {
  id: true,
  title: true,
  description: true,
  updatedAt: true,
  instructorId: true,
  instructor: { select: { user: { select: { id: true, name: true } } } },
  versions: { select: VERSION_SELECT },
} satisfies Prisma.CourseSelect;

type CourseWithVersions = Prisma.CourseGetPayload<{ select: typeof COURSE_SELECT }>;

export const NO_DRAFT_MESSAGE = 'El curso ya está publicado y no se puede editar';

export function teamAccessWhere(userId: string): Prisma.CourseVersionWhereInput {
  return {
    teamCourses: { some: { team: { members: { some: { userId, leftAt: null } } } } },
  };
}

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
    const course = await this.findCourse(courseId);

    if (this.isCourseInstructor(course, userId, role)) {
      return this.toReadable(course, this.editableVersion(course.versions), true);
    }
    if (role !== UserRole.collaborator) {
      throw this.noAccess();
    }

    const versionId = await this.findAccessibleVersionId(courseId, userId);
    if (!versionId) {
      throw this.noAccess();
    }
    return this.toReadable(course, course.versions.find((v) => v.id === versionId), false);
  }

  private async findCourse(courseId: string): Promise<CourseWithVersions> {
    const course = await this.tenantPrisma.course.findUnique({
      where: { id: courseId },
      select: COURSE_SELECT,
    });
    if (!course) {
      throw new NotFoundException(`No existe un curso con id ${courseId} en este workspace`);
    }
    return course;
  }

  private isCourseInstructor(course: CourseWithVersions, userId: string, role: UserRole): boolean {
    return role === UserRole.instructor && course.instructorId === userId;
  }

  private editableVersion(versions: CourseVersionData[]): CourseVersionData | undefined {
    const byStatus = (status: VersionStatus) => versions.find((v) => v.status === status);
    return byStatus(VersionStatus.draft) ?? byStatus(VersionStatus.published);
  }

  private async findAccessibleVersionId(courseId: string, userId: string): Promise<string | null> {
    const assignment = await this.tenantPrisma.courseAssignment.findFirst({
      where: {
        userId,
        status: { not: AssignmentStatus.expired },
        courseVersion: { courseId, ...teamAccessWhere(userId) },
      },
      orderBy: { assignedAt: 'desc' },
      select: { courseVersionId: true },
    });
    return assignment?.courseVersionId ?? null;
  }

  private toReadable(
    { id, title, description, updatedAt, versions, instructor }: CourseWithVersions,
    version: CourseVersionData | undefined,
    isEditor: boolean,
  ): ReadableCourse {
    if (!version) {
      throw new NotFoundException('El curso no tiene una versión disponible');
    }
    return {
      course: {
        id,
        title,
        description,
        updatedAt,
        status: effectiveStatus(versions),
        instructor: instructor?.user ?? null,
      },
      version,
      isEditor,
    };
  }

  private noAccess(): ForbiddenException {
    return new ForbiddenException('No tienes acceso a este curso');
  }
}
