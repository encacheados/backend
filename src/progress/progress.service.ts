import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AssignmentFactsRow,
  buildAssignmentFactsSelect,
  toAssignmentFacts,
} from '../assignments/assignment-facts';
import { resolveAssignmentState } from '../assignments/assignment-state';
import { calculateProgressPercentage } from '../assignments/progress';
import { NO_COURSE_ACCESS, REVOKED_COURSE_ACCESS } from '../courses/access/course-api-errors';
import { AssignmentStatus, Prisma } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { CourseCompletionService } from './course-completion.service';
import { CourseStateResponse } from './course-state.response';
import { ModuleCompletionResponse } from './module-completion.response';
import { MODULE_NOT_IN_COURSE, OVERDUE_READ_ONLY } from './progress-api-errors';
import { CompletionResult, LearnerAssignment } from './progress.types';

@Injectable()
export class ProgressService {
  constructor(
    @InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient,
    private readonly courseCompletion: CourseCompletionService,
  ) {}

  async findCourseState(userId: string, courseId: string): Promise<CourseStateResponse> {
    const assignment = await this.findLearnerAssignment(userId, courseId);
    this.ensureCanViewMaterials(assignment);

    const modules = await this.tenantPrisma.module.findMany({
      where: { courseVersionId: assignment.courseVersionId },
      orderBy: { position: 'asc' },
      select: {
        progress: {
          where: { assignmentId: assignment.id, completedAt: { not: null } },
          select: { moduleId: true },
        },
      },
    });
    const pendingIndex = modules.findIndex(({ progress }) => progress.length === 0);
    return {
      currentModuleIndex: pendingIndex === -1 ? modules.length : pendingIndex,
      attemptsLeft: assignment.attemptsLeft,
    };
  }

  async openModule(userId: string, courseId: string, moduleId: string): Promise<void> {
    const assignment = await this.findLearnerAssignment(userId, courseId);
    this.ensureCanViewMaterials(assignment);
    await this.assertModuleInVersion(moduleId, assignment.courseVersionId);

    await this.tenantPrisma.$transaction(async (tx) => {
      await this.markModuleStarted(tx, assignment.id, moduleId);
      await this.markAssignmentStarted(tx, assignment.id);
    });
  }

  async completeModule(
    userId: string,
    courseId: string,
    moduleId: string,
  ): Promise<ModuleCompletionResponse> {
    const assignment = await this.findLearnerAssignment(userId, courseId);
    this.ensureCanProgress(assignment);
    await this.assertModuleInVersion(moduleId, assignment.courseVersionId);

    return this.tenantPrisma.$transaction(async (tx) => {
      await this.markModuleStarted(tx, assignment.id, moduleId);
      await this.markModuleCompleted(tx, assignment.id, moduleId);
      await this.markAssignmentStarted(tx, assignment.id);
      const result = await this.courseCompletion.tryComplete(tx, assignment.id);
      return this.buildModuleCompletion(result);
    });
  }

  private buildModuleCompletion({
    completed,
    completedModules,
    totalModules,
  }: CompletionResult): ModuleCompletionResponse {
    return {
      progressPercentage: calculateProgressPercentage(completedModules, totalModules),
      courseCompleted: completed,
    };
  }

  private async findLearnerAssignment(userId: string, courseId: string): Promise<LearnerAssignment> {
    const rows = await this.tenantPrisma.courseAssignment.findMany({
      where: { userId, courseVersion: { courseId } },
      select: buildAssignmentFactsSelect(userId),
    });
    const assignments = rows.map((row) => this.buildLearnerAssignment(row));
    return this.pickCurrentAssignment(assignments);
  }

  private buildLearnerAssignment(row: AssignmentFactsRow): LearnerAssignment {
    return {
      id: row.id,
      courseVersionId: row.courseVersion.id,
      attemptsLeft: this.countAttemptsLeft(row),
      state: resolveAssignmentState(toAssignmentFacts(row)),
    };
  }

  private countAttemptsLeft({ _count, courseVersion }: AssignmentFactsRow): number | null {
    const { maxAttempts } = courseVersion;
    return maxAttempts === null ? null : Math.max(maxAttempts - _count.attempts, 0);
  }

  private pickCurrentAssignment(assignments: LearnerAssignment[]): LearnerAssignment {
    const current =
      assignments.find(({ state }) => state.canViewMaterials) ?? assignments.at(0);
    if (!current) {
      throw new ForbiddenException(NO_COURSE_ACCESS);
    }
    return current;
  }

  private ensureCanViewMaterials({ state }: LearnerAssignment): void {
    if (!state.canViewMaterials) {
      throw new ForbiddenException(REVOKED_COURSE_ACCESS);
    }
  }

  private ensureCanProgress(assignment: LearnerAssignment): void {
    this.ensureCanViewMaterials(assignment);
    if (this.isReadOnly(assignment)) {
      throw new ForbiddenException(OVERDUE_READ_ONLY);
    }
  }

  private isReadOnly({ state }: LearnerAssignment): boolean {
    return state.accessState === 'overdue_read_only';
  }

  private async assertModuleInVersion(moduleId: string, courseVersionId: string): Promise<void> {
    const module = await this.tenantPrisma.module.findFirst({
      where: { id: moduleId, courseVersionId },
      select: { id: true },
    });
    if (!module) {
      throw new NotFoundException(MODULE_NOT_IN_COURSE);
    }
  }

  private async markModuleStarted(
    tx: Prisma.TransactionClient,
    assignmentId: bigint,
    moduleId: string,
  ): Promise<void> {
    await tx.moduleProgress.upsert({
      where: { assignmentId_moduleId: { assignmentId, moduleId } },
      create: { assignmentId, moduleId },
      update: {},
    });
  }

  private async markModuleCompleted(
    tx: Prisma.TransactionClient,
    assignmentId: bigint,
    moduleId: string,
  ): Promise<void> {
    await tx.moduleProgress.updateMany({
      where: { assignmentId, moduleId, completedAt: null },
      data: { completedAt: new Date() },
    });
  }

  private async markAssignmentStarted(tx: Prisma.TransactionClient, assignmentId: bigint): Promise<void> {
    await tx.courseAssignment.updateMany({
      where: { id: assignmentId, status: AssignmentStatus.pending },
      data: { status: AssignmentStatus.in_progress, startedAt: new Date() },
    });
  }
}
