import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityType, Prisma, UserRole } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { CourseAccessService } from './course-access.service';
import { nextPosition, recordAudit, withConcurrentChange } from './course-content';
import { CreateQuestionDto } from './dto/create-question.dto';

const QUESTION_SELECT = {
  id: true,
  prompt: true,
  position: true,
  options: {
    orderBy: { position: 'asc' },
    select: { id: true, content: true, isCorrect: true },
  },
} satisfies Prisma.QuestionSelect;

type StoredQuestion = Prisma.QuestionGetPayload<{ select: typeof QUESTION_SELECT }>;

export interface OptionResponse {
  id: string;
  content: string;
  isCorrect?: boolean;
}

export interface QuestionResponse {
  id: string;
  courseId: string;
  prompt: string;
  position: number;
  options: OptionResponse[];
}

@Injectable()
export class CourseQuestionsService {
  constructor(
    @InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient,
    private readonly courseAccess: CourseAccessService,
  ) {}

  async list(courseId: string, userId: string, role: UserRole): Promise<QuestionResponse[]> {
    const { version, isEditor } = await this.courseAccess.resolveReadable(courseId, userId, role);
    const questions = await this.tenantPrisma.question.findMany({
      where: { courseVersionId: version.id },
      orderBy: { position: 'asc' },
      select: QUESTION_SELECT,
    });
    return questions.map((question) => this.toResponse(question, courseId, isEditor));
  }

  async create(
    workspaceId: string,
    userId: string,
    courseId: string,
    { prompt, options }: CreateQuestionDto,
  ): Promise<QuestionResponse> {
    const draft = await this.courseAccess.findDraft(workspaceId, courseId);

    const question = await withConcurrentChange(() =>
      this.tenantPrisma.$transaction(async (tx) => {
        const { _max } = await tx.question.aggregate({
          where: { courseVersionId: draft.id },
          _max: { position: true },
        });
        const created = await tx.question.create({
          data: {
            courseVersionId: draft.id,
            prompt,
            position: nextPosition(_max.position),
            options: {
              create: options.map(({ content, isCorrect }, index) => ({
                content,
                isCorrect,
                position: index + 1,
              })),
            },
          },
          select: QUESTION_SELECT,
        });
        await this.audit(tx, workspaceId, userId, courseId, 'agregada al');
        return created;
      }),
    );

    return this.toResponse(question, courseId, true);
  }

  async remove(
    workspaceId: string,
    userId: string,
    courseId: string,
    questionId: string,
  ): Promise<void> {
    const draft = await this.courseAccess.findDraft(workspaceId, courseId);
    const question = await this.tenantPrisma.question.findFirst({
      where: { id: questionId, courseVersionId: draft.id },
      select: { id: true },
    });
    if (!question) {
      throw new NotFoundException(`No existe una pregunta con id ${questionId} en este curso`);
    }

    await this.tenantPrisma.$transaction(async (tx) => {
      await tx.questionOption.deleteMany({ where: { questionId: question.id } });
      await tx.question.delete({ where: { id: question.id } });
      await this.audit(tx, workspaceId, userId, courseId, 'eliminada del');
    });
  }

  private toResponse(
    { options, ...question }: StoredQuestion,
    courseId: string,
    isEditor: boolean,
  ): QuestionResponse {
    return {
      ...question,
      courseId,
      options: isEditor ? options : options.map(({ id, content }) => ({ id, content })),
    };
  }

  private async audit(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    userId: string,
    courseId: string,
    action: 'agregada al' | 'eliminada del',
  ): Promise<void> {
    const { title } = await tx.course.findUniqueOrThrow({
      where: { id: courseId },
      select: { title: true },
    });
    await recordAudit(tx, {
      workspaceId,
      authorUserId: userId,
      entityType: EntityType.course,
      entityId: courseId,
      description: `Pregunta ${action} curso "${title}"`,
    });
  }
}
