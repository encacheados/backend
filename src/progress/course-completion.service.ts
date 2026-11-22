import { Injectable } from '@nestjs/common';
import { issueCertificate } from '../certificates/certificate-issuer';
import { AssignmentStatus, Prisma } from '../generated/prisma/client';
import { CompletionProgress, CompletionResult } from './progress.types';

const COMPLETION_SELECT = {
  status: true,
  _count: {
    select: {
      moduleProgress: { where: { completedAt: { not: null } } },
      attempts: { where: { passed: true } },
    },
  },
  courseVersion: { select: { _count: { select: { modules: true, questions: true } } } },
} satisfies Prisma.CourseAssignmentSelect;

type CompletionRow = Prisma.CourseAssignmentGetPayload<{ select: typeof COMPLETION_SELECT }>;

@Injectable()
export class CourseCompletionService {
  async tryComplete(tx: Prisma.TransactionClient, assignmentId: bigint): Promise<CompletionResult> {
    await this.lockAssignment(tx, assignmentId);
    const progress = await this.findCompletionProgress(tx, assignmentId);
    const completed = await this.completeIfEligible(tx, assignmentId, progress);
    const { completedModules, totalModules } = progress;
    return { completed, completedModules, totalModules };
  }

  private async lockAssignment(tx: Prisma.TransactionClient, assignmentId: bigint): Promise<void> {
    await tx.$queryRaw`SELECT 1 FROM course_assignments WHERE id = ${assignmentId} FOR NO KEY UPDATE`;
  }

  private async findCompletionProgress(
    tx: Prisma.TransactionClient,
    assignmentId: bigint,
  ): Promise<CompletionProgress> {
    const row = await tx.courseAssignment.findUniqueOrThrow({
      where: { id: assignmentId },
      select: COMPLETION_SELECT,
    });
    return this.buildCompletionProgress(row);
  }

  private buildCompletionProgress({ status, _count, courseVersion }: CompletionRow): CompletionProgress {
    return {
      status,
      completedModules: _count.moduleProgress,
      totalModules: courseVersion._count.modules,
      questionsCount: courseVersion._count.questions,
      passedAttempts: _count.attempts,
    };
  }

  private async completeIfEligible(
    tx: Prisma.TransactionClient,
    assignmentId: bigint,
    progress: CompletionProgress,
  ): Promise<boolean> {
    if (this.isAlreadyCompleted(progress)) return true;
    if (!this.meetsCompletionRule(progress)) return false;

    await this.markCompleted(tx, assignmentId);
    await issueCertificate(tx, assignmentId);
    return true;
  }

  private isAlreadyCompleted({ status }: CompletionProgress): boolean {
    return status === AssignmentStatus.completed;
  }

  private meetsCompletionRule(progress: CompletionProgress): boolean {
    return this.areAllModulesDone(progress) && this.isEvaluationPassed(progress);
  }

  private areAllModulesDone({ completedModules, totalModules }: CompletionProgress): boolean {
    return totalModules > 0 && completedModules === totalModules;
  }

  private isEvaluationPassed({ questionsCount, passedAttempts }: CompletionProgress): boolean {
    const hasEvaluation = questionsCount > 0;
    return !hasEvaluation || passedAttempts > 0;
  }

  private async markCompleted(tx: Prisma.TransactionClient, assignmentId: bigint): Promise<void> {
    await tx.courseAssignment.updateMany({
      where: { id: assignmentId, status: { not: AssignmentStatus.completed } },
      data: { status: AssignmentStatus.completed, completedAt: new Date() },
    });
  }
}
