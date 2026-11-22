import { Injectable, Logger } from '@nestjs/common';
import {
  AssignmentFactsRow,
  buildAssignmentFactsSelect,
  toAssignmentFacts,
} from '../assignments/assignment-facts';
import { AssignmentStatus, UserStatus } from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import { isPrismaError, PrismaErrorCode } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { pickReminderKind } from './reminder-selection';
import { buildReminderMail, DEFAULT_REMINDERS_TIMEZONE } from './reminder-templates';
import {
  PendingReminder,
  Recipient,
  ReminderCandidate,
  ReminderRunResult,
  SendOutcome,
} from './reminder.types';

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  async runOnce(now: Date = new Date()): Promise<ReminderRunResult> {
    const result: ReminderRunResult = { sent: 0, skipped: 0, failed: 0 };
    const candidates = await this.findCandidateAssignments();
    for (const candidate of candidates) {
      const reminder = toPendingReminder(candidate, now);
      if (!reminder) continue;
      result[await this.deliver(reminder)] += 1;
    }
    this.logger.log(`Recordatorios: ${JSON.stringify(result)}`);
    return result;
  }

  private async findCandidateAssignments(): Promise<ReminderCandidate[]> {
    const workspaces = await this.prisma.workspace.findMany({ select: { id: true, name: true } });
    const candidates: ReminderCandidate[] = [];
    for (const workspace of workspaces) {
      for (const recipient of await this.findActiveMembers(workspace.id)) {
        const assignments = await this.findOpenAssignments(workspace.id, recipient.userId);
        candidates.push(...assignments.map((assignment) => ({ workspace, recipient, assignment })));
      }
    }
    return candidates;
  }

  private findActiveMembers(workspaceId: string): Promise<Recipient[]> {
    return this.prisma.userWorkspace.findMany({
      where: { workspaceId, status: UserStatus.active },
      select: { userId: true, status: true, user: { select: { name: true, email: true } } },
    });
  }

  private findOpenAssignments(workspaceId: string, userId: string): Promise<AssignmentFactsRow[]> {
    return this.prisma.courseAssignment.findMany({
      where: { workspaceId, userId, status: { not: AssignmentStatus.completed } },
      select: buildAssignmentFactsSelect(userId),
    });
  }

  private async deliver(reminder: PendingReminder): Promise<SendOutcome> {
    const deliveryId = await this.claimDelivery(reminder);
    if (deliveryId === null) return 'skipped';
    try {
      await this.send(reminder);
      return 'sent';
    } catch (error) {
      await this.releaseDelivery(deliveryId);
      this.logger.error(
        `No se pudo enviar el aviso ${reminder.kind} de la asignación ${reminder.assignment.id}: ${(error as Error).message}`,
      );
      return 'failed';
    }
  }

  private async claimDelivery(reminder: PendingReminder): Promise<bigint | null> {
    try {
      const delivery = await this.prisma.reminderDelivery.create({
        data: {
          workspaceId: reminder.workspace.id,
          userId: reminder.recipient.userId,
          assignmentId: reminder.assignment.id,
          kind: reminder.kind,
          dueAt: reminder.dueAt,
        },
        select: { id: true },
      });
      return delivery.id;
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) return null;
      throw error;
    }
  }

  private async releaseDelivery(id: bigint): Promise<void> {
    await this.prisma.reminderDelivery.delete({ where: { id } });
  }

  private async send({ kind, dueAt, workspace, recipient, assignment }: PendingReminder) {
    const mail = buildReminderMail(
      {
        name: recipient.user.name,
        workspaceName: workspace.name,
        courses: [{ kind, courseTitle: assignment.courseVersion.course.title, dueAt }],
      },
      process.env.REMINDERS_TIMEZONE || DEFAULT_REMINDERS_TIMEZONE,
    );
    await this.mail.send({ to: recipient.user.email, ...mail });
  }
}

function toPendingReminder(candidate: ReminderCandidate, now: Date): PendingReminder | null {
  const facts = toAssignmentFacts(candidate.assignment);
  const userActive = candidate.recipient.status === UserStatus.active;
  const kind = pickReminderKind(facts, userActive, now);
  if (kind === null || facts.dueAt === null) return null;
  return { ...candidate, kind, dueAt: facts.dueAt };
}
