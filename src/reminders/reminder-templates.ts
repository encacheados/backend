import { ReminderKind } from '../generated/prisma/client';
import { ReminderMail, ReminderMailData } from './reminder.types';

export const DEFAULT_REMINDERS_TIMEZONE = 'America/Santiago';

const SUBJECTS: Record<ReminderKind, (courseTitle: string, dueDate: string) => string> = {
  due_in_7_days: (courseTitle, dueDate) => `Tu curso "${courseTitle}" vence el ${dueDate}`,
  due_in_1_day: (courseTitle, dueDate) =>
    `Queda menos de un día: tu curso "${courseTitle}" vence el ${dueDate}`,
};

export function buildReminderMail(
  kind: ReminderKind,
  data: ReminderMailData,
  timeZone: string = DEFAULT_REMINDERS_TIMEZONE,
): ReminderMail {
  const dueDate = formatDueDate(data.dueAt, timeZone);
  const paragraphs = [`Hola ${data.name}:`, ...buildBody(data, dueDate)];
  return {
    subject: SUBJECTS[kind](data.courseTitle, dueDate),
    text: paragraphs.join('\n\n'),
    html: paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('\n'),
  };
}

function buildBody(data: ReminderMailData, dueDate: string): string[] {
  const course = `"${data.courseTitle}" de ${data.workspaceName}`;
  return [
    `El curso ${course} vence el ${dueDate}.`,
    'Complétalo antes de esa fecha para poder rendir la evaluación.',
  ];
}

function formatDueDate(dueAt: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('es-CL', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone,
  }).format(dueAt);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
