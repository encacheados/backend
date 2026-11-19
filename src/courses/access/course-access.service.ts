import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole, VersionStatus } from '../../generated/prisma/client';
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

export function buildTeamAccessWhere(userId: string): Prisma.CourseVersionWhereInput {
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
      return this.buildEditorView(course);
    }
    if (role !== UserRole.collaborator) {
      throw this.createNoAccessError();
    }

    const versionId = await this.findAccessibleVersionId(courseId, userId);
    if (!versionId) {
      throw this.createNoAccessError();
    }
    return this.buildReaderView(course, versionId);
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

  private buildEditorView(course: CourseWithVersions): ReadableCourse {
    const version = this.pickEditableVersion(course.versions);
    return { ...this.buildReadableContent(course, version), isEditor: true };
  }

  private pickEditableVersion(versions: CourseVersionData[]): CourseVersionData | undefined {
    const findByStatus = (status: VersionStatus) => versions.find((v) => v.status === status);
    return findByStatus(VersionStatus.draft) ?? findByStatus(VersionStatus.published);
  }

  private async findAccessibleVersionId(courseId: string, userId: string): Promise<string | null> {
    const assignment = await this.tenantPrisma.courseAssignment.findFirst({
      where: { userId, courseVersion: { courseId, ...buildTeamAccessWhere(userId) } },
      select: { courseVersionId: true },
    });
    return assignment?.courseVersionId ?? null;
  }

  private buildReaderView(course: CourseWithVersions, versionId: string): ReadableCourse {
    const version = course.versions.find((v) => v.id === versionId);
    return { ...this.buildReadableContent(course, version), isEditor: false };
  }

  private buildReadableContent(
    { id, title, description, updatedAt, versions, instructor }: CourseWithVersions,
    version: CourseVersionData | undefined,
  ): Omit<ReadableCourse, 'isEditor'> {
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
    };
  }

  private createNoAccessError(): ForbiddenException {
    return new ForbiddenException('No tienes acceso a este curso');
  }
}
