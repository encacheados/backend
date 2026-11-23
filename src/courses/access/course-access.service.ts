import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AssignmentFactsRow,
  buildAssignmentFactsSelect,
  toAssignmentFacts,
} from '../../assignments/assignment-facts';
import { resolveAssignmentState } from '../../assignments/assignment-state';
import { Prisma, UserRole, VersionStatus } from '../../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../../prisma/tenant-prisma';
import { NO_COURSE_ACCESS, NO_DRAFT_MESSAGE, REVOKED_COURSE_ACCESS } from './course-api-errors';
import { ReadableCourse } from './course-access.types';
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
    if (!this.isCollaborator(role)) {
      throw new ForbiddenException(NO_COURSE_ACCESS);
    }

    const versionId = await this.findAccessibleVersionId(courseId, userId);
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

  private isCollaborator(role: UserRole): boolean {
    return role === UserRole.collaborator;
  }

  private buildEditorView(course: CourseWithVersions): ReadableCourse {
    const version = this.pickEditableVersion(course.versions);
    return { ...this.buildReadableContent(course, version), isEditor: true };
  }

  private pickEditableVersion(versions: CourseVersionData[]): CourseVersionData | undefined {
    const findByStatus = (status: VersionStatus) => versions.find((v) => v.status === status);
    return findByStatus(VersionStatus.draft) ?? findByStatus(VersionStatus.published);
  }

  async findReadableAssignment(courseId: string, userId: string): Promise<AssignmentFactsRow> {
    const assignments = await this.findCourseAssignments(courseId, userId);
    const readable = this.pickReadableAssignment(assignments);
    if (!readable) {
      throw this.createDeniedError(assignments);
    }
    return readable;
  }

  private async findAccessibleVersionId(courseId: string, userId: string): Promise<string> {
    const readable = await this.findReadableAssignment(courseId, userId);
    return readable.courseVersion.id;
  }

  private findCourseAssignments(courseId: string, userId: string): Promise<AssignmentFactsRow[]> {
    return this.tenantPrisma.courseAssignment.findMany({
      where: { userId, courseVersion: { courseId } },
      select: buildAssignmentFactsSelect(userId),
    });
  }

  private pickReadableAssignment(assignments: AssignmentFactsRow[]): AssignmentFactsRow | undefined {
    const now = new Date();
    return assignments.find(
      (assignment) => resolveAssignmentState(toAssignmentFacts(assignment), now).canViewMaterials,
    );
  }

  private createDeniedError(assignments: AssignmentFactsRow[]): ForbiddenException {
    const wasAssigned = assignments.length > 0;
    return new ForbiddenException(wasAssigned ? REVOKED_COURSE_ACCESS : NO_COURSE_ACCESS);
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
}
