import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AssignmentFactsRow,
  buildAssignmentFactsSelect,
  toAssignmentFacts,
} from '../assignments/assignment-facts';
import { resolveAssignmentState } from '../assignments/assignment-state';
import { NO_COURSE_ACCESS, REVOKED_COURSE_ACCESS } from '../courses/access/course-api-errors';
import { AssignmentStatus, Prisma } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { MODULE_NOT_IN_COURSE } from './progress-api-errors';
import { LearnerAssignment } from './progress.types';

@Injectable()
export class ProgressService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async openModule(userId: string, courseId: string, moduleId: string): Promise<void> {
    const assignment = await this.findLearnerAssignment(userId, courseId);
    this.ensureCanViewMaterials(assignment);
    await this.assertModuleInVersion(moduleId, assignment.courseVersionId);

    await this.tenantPrisma.$transaction(async (tx) => {
      await this.markModuleStarted(tx, assignment.id, moduleId);
      await this.markAssignmentStarted(tx, assignment.id);
    });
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
      state: resolveAssignmentState(toAssignmentFacts(row)),
    };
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

  private async markAssignmentStarted(tx: Prisma.TransactionClient, assignmentId: bigint): Promise<void> {
    await tx.courseAssignment.updateMany({
      where: { id: assignmentId, status: AssignmentStatus.pending },
      data: { status: AssignmentStatus.in_progress, startedAt: new Date() },
    });
  }
}
