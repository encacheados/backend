import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityType, Prisma, UserRole } from '../../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../../prisma/tenant-prisma';
import { CourseAccessService } from '../access/course-access.service';
import { QuestionResponse } from './course-question.response';
import { recordAudit } from '../../common/audit-events/record-audit';
import { nextPosition, withConcurrentChange } from '../access/course-content';
import { CreateQuestionDto, CreateQuestionOptionDto } from './dto/create-question.dto';
import { UpdateQuestionDto, UpdateQuestionsDto } from './dto/update-questions.dto';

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

function sameOptions(
  stored: StoredQuestion['options'],
  incoming: CreateQuestionOptionDto[],
): boolean {
  return (
    stored.length === incoming.length &&
    stored.every(
      ({ content, isCorrect }, index) =>
        content === incoming[index].content && isCorrect === incoming[index].isCorrect,
    )
  );
}

function toOptionRows(questionId: string, options: CreateQuestionOptionDto[]) {
  return options.map(({ content, isCorrect }, index) => ({
    questionId,
    content,
    isCorrect,
    position: index + 1,
  }));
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

  async update(
    workspaceId: string,
    userId: string,
    courseId: string,
    { questions }: UpdateQuestionsDto,
  ): Promise<QuestionResponse[]> {
    const draft = await this.courseAccess.findDraft(workspaceId, courseId);

    const result = await withConcurrentChange(() =>
      this.tenantPrisma.$transaction(async (tx) => {
        const stored = await tx.question.findMany({
          where: { courseVersionId: draft.id },
          orderBy: { position: 'asc' },
          select: QUESTION_SELECT,
        });
        const storedById = new Map(stored.map((question) => [question.id, question]));
        const unknown = questions.find(({ id }) => !storedById.has(id));
        if (unknown) {
          throw new NotFoundException(`No existe una pregunta con id ${unknown.id} en este curso`);
        }

        let changed = false;
        for (const question of questions) {
          if (await this.applyChanges(tx, storedById.get(question.id)!, question)) {
            await this.audit(tx, workspaceId, userId, courseId, 'editada en');
            changed = true;
          }
        }
        if (!changed) return stored;

        return tx.question.findMany({
          where: { courseVersionId: draft.id },
          orderBy: { position: 'asc' },
          select: QUESTION_SELECT,
        });
      }),
    );

    return result.map((question) => this.toResponse(question, courseId, true));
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

  private async applyChanges(
    tx: Prisma.TransactionClient,
    stored: StoredQuestion,
    { id, prompt, options }: UpdateQuestionDto,
  ): Promise<boolean> {
    const promptChanged = stored.prompt !== prompt;
    const optionsChanged = !sameOptions(stored.options, options);

    if (promptChanged) {
      await tx.question.update({ where: { id }, data: { prompt } });
    }
    if (optionsChanged) {
      await tx.questionOption.deleteMany({ where: { questionId: id } });
      await tx.questionOption.createMany({ data: toOptionRows(id, options) });
    }
    return promptChanged || optionsChanged;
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
    action: 'agregada al' | 'eliminada del' | 'editada en',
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
