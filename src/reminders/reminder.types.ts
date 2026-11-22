import { AssignmentFactsRow } from '../assignments/assignment-facts';
import { ReminderKind, UserStatus } from '../generated/prisma/client';
import { MailMessage } from '../mail/mail.service';

export interface ReminderRunResult {
  sent: number;
  skipped: number;
  failed: number;
}

export interface Recipient {
  userId: string;
  status: UserStatus;
  user: { name: string; email: string };
}

export interface ReminderCandidate {
  workspace: { id: string; name: string };
  recipient: Recipient;
  assignment: AssignmentFactsRow;
}

export interface PendingReminder extends ReminderCandidate {
  kind: ReminderKind;
  dueAt: Date;
}

export interface ReminderGroup {
  workspace: ReminderCandidate['workspace'];
  recipient: Recipient;
  reminders: PendingReminder[];
}

export interface ClaimedDelivery {
  id: bigint;
  assignmentId: bigint;
}

export interface ReminderMailCourse {
  kind: ReminderKind;
  courseTitle: string;
  dueAt: Date;
}

export interface FormattedCourse {
  kind: ReminderKind;
  title: string;
  dueDate: string;
}

export interface ReminderMailData {
  name: string;
  workspaceName: string;
  courses: ReminderMailCourse[];
}

export type ReminderMail = Omit<MailMessage, 'to'>;
