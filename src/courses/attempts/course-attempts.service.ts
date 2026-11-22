import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AssignmentFactsRow, toAssignmentFacts } from '../../assignments/assignment-facts';
import { resolveAssignmentState } from '../../assignments/assignment-state';
import { resolveBlockedReason } from '../../collaborator-courses/course-groups';
import { AssignmentStatus, Prisma, UserRole } from '../../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../../prisma/tenant-prisma';
import { CourseCompletionService } from '../../progress/course-completion.service';
import { CourseAccessService } from '../access/course-access.service';
import {
  ALREADY_PASSED,
  ATTEMPTS_EXHAUSTED,
  INCOMPLETE_ANSWERS,
  MODULES_INCOMPLETE,
  NO_COURSE_ACCESS,
  PAST_DUE,
} from '../access/course-api-errors';
import { AttemptResponse } from './course-attempt.response';
import { AttemptAnswerDto, SubmitAttemptDto } from './dto/submit-attempt.dto';

const GRADING_SELECT = {
  passingScore: true,
  questions: { select: { id: true, options: { select: { id: true, isCorrect: true } } } },
} satisfies Prisma.CourseVersionSelect;

type GradedQuestion = Prisma.CourseVersionGetPayload<{
  select: typeof GRADING_SELECT;
}>['questions'][number];

function grade(questions: GradedQuestion[], answers: AttemptAnswerDto[]): number {
  const chosen = new Map(answers.map(({ questionId, optionId }) => [questionId, optionId]));
  if (chosen.size !== questions.length || questions.some(({ id }) => !chosen.has(id))) {
    throw new BadRequestException(INCOMPLETE_ANSWERS);
  }

  const correct = questions.filter(({ id, options }) => {
    const optionId = chosen.get(id);
    const option = options.find((candidate) => candidate.id === optionId);
    if (!option) {
      throw new BadRequestException(`La alternativa ${optionId} no es de la pregunta ${id}`);
    }
    return option.isCorrect;
  }).length;

  return Math.round((correct / questions.length) * 10000) / 100;
}

@Injectable()
export class CourseAttemptsService {
  constructor(
    @InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient,
    private readonly courseAccess: CourseAccessService,
    private readonly courseCompletion: CourseCompletionService,
  ) {}

  async submit(
    userId: string,
    role: UserRole,
    courseId: string,
    { answers }: SubmitAttemptDto,
  ): Promise<AttemptResponse> {
    if (role !== UserRole.collaborator) {
      throw new ForbiddenException(NO_COURSE_ACCESS);
    }
    const now = new Date();
    const assignment = await this.courseAccess.findReadableAssignment(courseId, userId);
    this.assertCanTakeEvaluation(assignment, now);

    const { passingScore, questions } = await this.tenantPrisma.courseVersion.findUniqueOrThrow({
      where: { id: assignment.courseVersion.id },
      select: GRADING_SELECT,
    });
    const score = grade(questions, answers);
    const minimum = Number(passingScore);
    const passed = score >= minimum;
    const { maxAttempts } = assignment.courseVersion;

    const attemptNumber = await this.tenantPrisma.$transaction(async (tx) => {
      const attempt = await tx.evaluationAttempt.create({
        data: { assignmentId: assignment.id, startedAt: now, submittedAt: now, score, passed },
        select: { attemptNumber: true },
      });
      const current = await tx.courseAssignment.findUniqueOrThrow({
        where: { id: assignment.id },
        select: { status: true },
      });
      if (current.status === AssignmentStatus.completed) {
        throw new ConflictException(ALREADY_PASSED);
      }
      if (maxAttempts !== null && attempt.attemptNumber > maxAttempts) {
        throw new ConflictException(ATTEMPTS_EXHAUSTED);
      }

      if (passed) {
        await this.courseCompletion.tryComplete(tx, assignment.id);
      }
      return attempt.attemptNumber;
    });

    return {
      attemptNumber,
      score,
      passed,
      passingScore: minimum,
      attemptsLeft: maxAttempts === null ? null : maxAttempts - attemptNumber,
    };
  }

  private assertCanTakeEvaluation(assignment: AssignmentFactsRow, now: Date): void {
    const facts = toAssignmentFacts(assignment);
    if (!resolveAssignmentState(facts, now).canTakeEvaluation) {
      const reason = resolveBlockedReason(facts, now);
      if (reason === 'past_due') throw new ConflictException(PAST_DUE);
      if (reason === 'attempts_exhausted') throw new ConflictException(ATTEMPTS_EXHAUSTED);
      throw new ConflictException(ALREADY_PASSED);
    }
    if (assignment._count.moduleProgress < assignment.courseVersion._count.modules) {
      throw new ConflictException(MODULES_INCOMPLETE);
    }
  }
}
