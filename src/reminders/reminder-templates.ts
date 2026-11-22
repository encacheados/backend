import { ReminderKind } from '../generated/prisma/client';
import {
  FormattedCourse,
  ReminderMail,
  ReminderMailCourse,
  ReminderMailData,
} from './reminder.types';

export const DEFAULT_REMINDERS_TIMEZONE = 'America/Santiago';

const SUBJECTS: Record<ReminderKind, (courseTitle: string, dueDate: string) => string> = {
  due_in_7_days: (courseTitle, dueDate) => `Tu curso "${courseTitle}" vence el ${dueDate}`,
  due_in_1_day: (courseTitle, dueDate) =>
    `Queda menos de un día: tu curso "${courseTitle}" vence el ${dueDate}`,
};

export function buildReminderMail(
  data: ReminderMailData,
  timeZone: string = DEFAULT_REMINDERS_TIMEZONE,
): ReminderMail {
  const courses = data.courses.map((course) => toFormattedCourse(course, timeZone));
  const hasSingleCourse = courses.length === 1;
  return hasSingleCourse ? buildSingleMail(data, courses[0]) : buildDigestMail(data, courses);
}

function toFormattedCourse(course: ReminderMailCourse, timeZone: string): FormattedCourse {
  return {
    kind: course.kind,
    title: course.courseTitle,
    dueDate: formatDueDate(course.dueAt, timeZone),
  };
}

function buildSingleMail(data: ReminderMailData, course: FormattedCourse): ReminderMail {
  const paragraphs = [
    greeting(data),
    `El curso "${course.title}" de ${data.workspaceName} vence el ${course.dueDate}.`,
    'Complétalo antes de esa fecha para poder rendir la evaluación.',
  ];
  return {
    subject: SUBJECTS[course.kind](course.title, course.dueDate),
    text: paragraphs.join('\n\n'),
    html: paragraphs.map(renderParagraph).join('\n'),
  };
}

function buildDigestMail(data: ReminderMailData, courses: FormattedCourse[]): ReminderMail {
  const intro = `Estos cursos de ${data.workspaceName} están por vencer:`;
  const closing = 'Complétalos antes de esas fechas para poder rendir la evaluación.';
  const items = courses.map(describeCourse);
  return {
    subject: `Tienes ${courses.length} cursos por vencer, el primero el ${courses[0].dueDate}`,
    text: [greeting(data), intro, items.map((item) => `- ${item}`).join('\n'), closing].join(
      '\n\n',
    ),
    html: [
      renderParagraph(greeting(data)),
      renderParagraph(intro),
      renderList(items),
      renderParagraph(closing),
    ].join('\n'),
  };
}

function greeting({ name }: ReminderMailData): string {
  return `Hola ${name}:`;
}

function describeCourse({ kind, title, dueDate }: FormattedCourse): string {
  const urgency = kind === ReminderKind.due_in_1_day ? ' (queda menos de un día)' : '';
  return `"${title}": vence el ${dueDate}${urgency}`;
}

function renderParagraph(value: string): string {
  return `<p>${escapeHtml(value)}</p>`;
}

function renderList(items: string[]): string {
  const rows = items.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  return `<ul>${rows}</ul>`;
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
