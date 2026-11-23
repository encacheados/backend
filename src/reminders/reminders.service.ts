import { Injectable, Logger } from '@nestjs/common';
import {
  AssignmentFactsRow,
  buildAssignmentFactsSelect,
  toAssignmentFacts,
} from '../assignments/assignment-facts';
import { AssignmentStatus, UserStatus } from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { groupRemindersByRecipient } from './reminder-grouping';
import { pickReminderKind } from './reminder-selection';
import { buildReminderMail, DEFAULT_REMINDERS_TIMEZONE } from './reminder-templates';
import {
  ClaimedDelivery,
  PendingReminder,
  Recipient,
  ReminderCandidate,
  ReminderGroup,
  ReminderRunResult,
} from './reminder.types';

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  async runOnce(now: Date = new Date()): Promise<ReminderRunResult> {
    const candidates = await this.findCandidateAssignments();
    const reminders = toPendingReminders(candidates, now);
    const result: ReminderRunResult = { sent: 0, skipped: 0, failed: 0 };
    for (const group of groupRemindersByRecipient(reminders)) {
      addToResult(result, await this.deliver(group));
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

  private async deliver(group: ReminderGroup): Promise<ReminderRunResult> {
    const deliveries = await this.claimDeliveries(group);
    const skipped = group.reminders.length - deliveries.length;
    if (deliveries.length === 0) return { sent: 0, skipped, failed: 0 };
    try {
      await this.send(keepClaimedReminders(group, deliveries));
      return { sent: 1, skipped, failed: 0 };
    } catch (error) {
      this.logSendFailure(deliveries, error);
      await this.releaseDeliveries(deliveries);
      return { sent: 0, skipped, failed: 1 };
    }
  }

  private claimDeliveries({ workspace, recipient, reminders }: ReminderGroup) {
    return this.prisma.reminderDelivery.createManyAndReturn({
      data: reminders.map(({ assignment, kind, dueAt }) => ({
        workspaceId: workspace.id,
        userId: recipient.userId,
        assignmentId: assignment.id,
        kind,
        dueAt,
      })),
      skipDuplicates: true,
      select: { id: true, assignmentId: true },
    });
  }

  private async releaseDeliveries(deliveries: ClaimedDelivery[]): Promise<void> {
    await this.prisma.reminderDelivery.deleteMany({
      where: { id: { in: deliveries.map(({ id }) => id) } },
    });
  }

  private async send({ workspace, recipient, reminders }: ReminderGroup): Promise<void> {
    const mail = buildReminderMail(
      {
        name: recipient.user.name,
        workspaceName: workspace.name,
        courses: reminders.map(({ kind, dueAt, assignment }) => ({
          kind,
          dueAt,
          courseTitle: assignment.courseVersion.course.title,
        })),
      },
      process.env.REMINDERS_TIMEZONE || DEFAULT_REMINDERS_TIMEZONE,
    );
    await this.mail.send({ to: recipient.user.email, ...mail });
  }

  private logSendFailure(deliveries: ClaimedDelivery[], error: unknown): void {
    const assignmentIds = deliveries.map(({ assignmentId }) => assignmentId).join(', ');
    this.logger.error(
      `No se pudo enviar el recordatorio de las asignaciones ${assignmentIds}: ${(error as Error).message}`,
    );
  }
}

function toPendingReminders(candidates: ReminderCandidate[], now: Date): PendingReminder[] {
  return candidates
    .map((candidate) => toPendingReminder(candidate, now))
    .filter((reminder) => reminder !== null);
}

function keepClaimedReminders(group: ReminderGroup, deliveries: ClaimedDelivery[]): ReminderGroup {
  const claimedIds = new Set(deliveries.map(({ assignmentId }) => assignmentId));
  const reminders = group.reminders.filter(({ assignment }) => claimedIds.has(assignment.id));
  return { ...group, reminders };
}

function addToResult(result: ReminderRunResult, outcome: ReminderRunResult): void {
  result.sent += outcome.sent;
  result.skipped += outcome.skipped;
  result.failed += outcome.failed;
}

function toPendingReminder(candidate: ReminderCandidate, now: Date): PendingReminder | null {
  const facts = toAssignmentFacts(candidate.assignment);
  const userActive = candidate.recipient.status === UserStatus.active;
  const kind = pickReminderKind(facts, userActive, now);
  if (kind === null || facts.dueAt === null) return null;
  return { ...candidate, kind, dueAt: facts.dueAt };
}
