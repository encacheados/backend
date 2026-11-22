import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  EntityType,
  Prisma,
  ResourceStatus,
  UserRole,
  UserStatus,
  VersionStatus,
} from '../generated/prisma/client';
import { PrismaErrorCode, isPrismaError } from '../prisma/prisma-errors';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { buildAuditEligibleTeamCourseWhere } from '../audits/audit-eligibility';
import { NO_DRAFT_MESSAGE } from './access/course-api-errors';
import { CourseAccessService } from './access/course-access.service';
import { ReadableCourse } from './access/course-access.types';
import {
  CourseDetail,
  CourseEvaluation,
  CourseInstructorResponse,
  CourseList,
  CourseResponse,
  MyCourseList,
  PublishResponse,
} from './course.response';
import { recordAudit } from '../common/audit-events/record-audit';
import { CollaboratorCourseGroups } from '../collaborator-courses/collaborator-course.response';
import { CollaboratorCoursesService } from '../collaborator-courses/collaborator-courses.service';
import { Readiness, checkReadiness } from './access/course-readiness';
import { effectiveStatus, effectiveStatusFilter } from './access/course-status';
import { CreateCourseDto } from './dto/create-course.dto';
import { ListCoursesQueryDto } from './dto/list-courses-query.dto';
import { UpdateCourseDto } from './dto/update-course.dto';

const COURSE_SELECT = {
  id: true,
  title: true,
  workspaceId: true,
} satisfies Prisma.CourseSelect;

const READINESS_SELECT = {
  modules: {
    orderBy: { position: 'asc' },
    select: {
      title: true,
      resources: { where: { status: ResourceStatus.ready }, select: { id: true }, take: 1 },
    },
  },
  questions: {
    orderBy: { position: 'asc' },
    select: { options: { select: { isCorrect: true } } },
  },
} satisfies Prisma.CourseVersionSelect;

@Injectable()
export class CoursesService {
  constructor(
    @InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient,
    private readonly courseAccess: CourseAccessService,
    private readonly collaboratorCourses: CollaboratorCoursesService,
  ) {}

  async list({
    status,
    hasInstructor,
    auditEligible,
    skip,
    take,
  }: ListCoursesQueryDto): Promise<CourseList> {
    const where: Prisma.CourseWhereInput = {
      ...(status && effectiveStatusFilter(status)),
      ...(hasInstructor !== undefined && {
        instructorId: hasInstructor ? { not: null } : null,
      }),
      ...(auditEligible && {
        AND: [{ versions: { some: { teamCourses: { some: buildAuditEligibleTeamCourseWhere() } } } }],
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

  async removeInstructor(authorId: string, workspaceId: string, courseId: string): Promise<void> {
    await this.tenantPrisma.$transaction(async (tx) => {
      const course = await tx.course.findUnique({
        where: { id: courseId },
        select: {
          title: true,
          instructorId: true,
          instructor: { select: { user: { select: { email: true } } } },
        },
      });
      if (!course) {
        throw new NotFoundException(`No existe un curso con id ${courseId} en este workspace`);
      }
      if (!course.instructorId || !course.instructor) {
        throw this.noInstructor();
      }

      const { count } = await tx.course.updateMany({
        where: { id: courseId, instructorId: course.instructorId },
        data: { instructorId: null },
      });
      if (count === 0) {
        throw this.noInstructor();
      }

      await tx.auditEvent.create({
        data: {
          workspaceId,
          authorUserId: authorId,
          entityType: EntityType.course,
          entityId: courseId,
          description: `Usuario ${course.instructor.user.email} quitado como instructor del curso "${course.title}"`,
        },
      });
    });
  }

  async listForMember(
    userId: string,
    role: UserRole,
  ): Promise<MyCourseList | CollaboratorCourseGroups> {
    switch (role) {
      case UserRole.instructor:
        return this.listForInstructor(userId);
      case UserRole.collaborator:
        return this.collaboratorCourses.listGroupedByStatus(userId);
      default:
        throw new ForbiddenException('Solo colaboradores e instructores tienen cursos propios');
    }
  }

  private async listForInstructor(userId: string): Promise<MyCourseList> {
    const courses = await this.tenantPrisma.course.findMany({
      where: { instructorId: userId },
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

  private noInstructor(): ConflictException {
    return new ConflictException('El curso no tiene instructor');
  }

  async create(
    workspaceId: string,
    authorId: string,
    { title, description, passingScore, maxAttempts }: CreateCourseDto,
  ): Promise<CourseResponse> {
    try {
      return await this.tenantPrisma.$transaction(async (tx) => {
        const course = await tx.course.create({
          data: { title, description, workspaceId },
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

  async getCourse(courseId: string, userId: string, role: UserRole): Promise<CourseDetail> {
    const readable = await this.courseAccess.resolveReadable(courseId, userId, role);
    return this.toDetail(readable);
  }

  async getEvaluation(courseId: string, userId: string, role: UserRole): Promise<CourseEvaluation> {
    const { version } = await this.courseAccess.resolveReadable(courseId, userId, role);
    return {
      courseId,
      maxAttempts: version.maxAttempts,
      passingScore: Number(version.passingScore),
    };
  }

  async updateCourse(
    workspaceId: string,
    userId: string,
    courseId: string,
    { name, description, passingScore, maxAttempts }: UpdateCourseDto,
  ): Promise<CourseDetail> {
    const draft = await this.findDraftForUpdate(workspaceId, courseId, {
      changesCourse: name !== undefined || description !== undefined,
      changesEvaluation: passingScore !== undefined || maxAttempts !== undefined,
    });

    await this.withUniqueTitle(() =>
      this.tenantPrisma.$transaction(async (tx) => {
        if (draft) {
          await tx.courseVersion.update({ where: { id: draft.id }, data: { passingScore, maxAttempts } });
        }
        const { title } = await tx.course.update({
          where: { id: courseId },
          data: { title: name, description, updatedAt: new Date() },
          select: { title: true },
        });
        await this.recordCourseEvent(tx, workspaceId, userId, courseId, `Curso "${title}" editado`);
      }),
    );

    return this.getCourse(courseId, userId, UserRole.instructor);
  }

  // La evaluación vive en la versión: solo se busca el borrador si cambia.
  private async findDraftForUpdate(
    workspaceId: string,
    courseId: string,
    { changesCourse, changesEvaluation }: { changesCourse: boolean; changesEvaluation: boolean },
  ) {
    if (!changesCourse && !changesEvaluation) {
      throw new BadRequestException('Envía al menos un campo para actualizar');
    }
    return changesEvaluation ? this.courseAccess.findDraft(workspaceId, courseId) : null;
  }

  private async withUniqueTitle<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw this.duplicateTitle();
      }
      throw error;
    }
  }

  async publish(workspaceId: string, userId: string, courseId: string): Promise<PublishResponse> {
    return this.tenantPrisma.$transaction(async (tx) => {
      const { title, instructorId, draftId } = await this.findPublishableDraft(tx, courseId);

      const { ready, missing } = await this.readinessOf(tx, draftId, instructorId !== null);
      if (!ready) {
        throw new UnprocessableEntityException(missing);
      }

      const publishedAt = await this.promoteDraft(tx, courseId, draftId);
      await this.recordCourseEvent(
        tx,
        workspaceId,
        userId,
        courseId,
        `Curso "${title}" publicado: listo para asignar`,
      );
      return { id: courseId, status: VersionStatus.published, publishedAt };
    });
  }

  private async toDetail({ course, version, isEditor }: ReadableCourse): Promise<CourseDetail> {
    const { title, ...rest } = course;
    const detail = { ...rest, name: title };
    if (!isEditor) return detail;

    const readiness =
      version.status === VersionStatus.draft
        ? await this.readinessOf(this.tenantPrisma, version.id, course.instructor !== null)
        : null;
    return { ...detail, readiness };
  }

  private async findPublishableDraft(tx: Prisma.TransactionClient, courseId: string) {
    const course = await tx.course.findUnique({
      where: { id: courseId },
      select: {
        title: true,
        instructorId: true,
        versions: { where: { status: VersionStatus.draft }, select: { id: true } },
      },
    });
    const [draft] = course?.versions ?? [];
    if (!course || !draft) {
      throw new ConflictException(NO_DRAFT_MESSAGE);
    }
    return { title: course.title, instructorId: course.instructorId, draftId: draft.id };
  }

  // Retira la versión publicada anterior: el índice permite una sola publicada por curso.
  private async promoteDraft(
    tx: Prisma.TransactionClient,
    courseId: string,
    draftId: string,
  ): Promise<Date> {
    await tx.courseVersion.updateMany({
      where: { courseId, status: VersionStatus.published },
      data: { status: VersionStatus.retired },
    });
    const publishedAt = new Date();
    const { count } = await tx.courseVersion.updateMany({
      where: { id: draftId, status: VersionStatus.draft },
      data: { status: VersionStatus.published, publishedAt },
    });
    if (count === 0) {
      throw new ConflictException(NO_DRAFT_MESSAGE);
    }
    return publishedAt;
  }

  private async readinessOf(
    client: Prisma.TransactionClient,
    versionId: string,
    hasInstructor: boolean,
  ): Promise<Readiness> {
    const { modules, questions } = await client.courseVersion.findUniqueOrThrow({
      where: { id: versionId },
      select: READINESS_SELECT,
    });
    return checkReadiness({
      hasInstructor,
      modules: modules.map(({ title, resources }) => ({ name: title, hasFile: resources.length > 0 })),
      questions: questions.map(({ options }) => ({
        optionCount: options.length,
        correctCount: options.filter(({ isCorrect }) => isCorrect).length,
      })),
    });
  }

  private recordCourseEvent(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    userId: string,
    courseId: string,
    description: string,
  ): Promise<void> {
    return recordAudit(tx, {
      workspaceId,
      authorUserId: userId,
      entityType: EntityType.course,
      entityId: courseId,
      description,
    });
  }

  private duplicateTitle(): ConflictException {
    return new ConflictException('Ya existe un curso con ese título en el workspace');
  }
}
