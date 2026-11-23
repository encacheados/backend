import { PendingReminder, ReminderGroup } from './reminder.types';

export function groupRemindersByRecipient(reminders: PendingReminder[]): ReminderGroup[] {
  const groups = new Map<string, ReminderGroup>();
  for (const reminder of reminders) {
    const key = recipientKey(reminder);
    const group = groups.get(key) ?? createGroup(reminder);
    group.reminders.push(reminder);
    groups.set(key, group);
  }
  return [...groups.values()].map(sortGroup);
}

function recipientKey({ workspace, recipient }: PendingReminder): string {
  return `${workspace.id}:${recipient.userId}`;
}

function createGroup({ workspace, recipient }: PendingReminder): ReminderGroup {
  return { workspace, recipient, reminders: [] };
}

function sortGroup(group: ReminderGroup): ReminderGroup {
  return { ...group, reminders: [...group.reminders].sort(compareByDueDateThenTitle) };
}

function compareByDueDateThenTitle(a: PendingReminder, b: PendingReminder): number {
  return (
    a.dueAt.getTime() - b.dueAt.getTime() || courseTitle(a).localeCompare(courseTitle(b), 'es')
  );
}

function courseTitle({ assignment }: PendingReminder): string {
  return assignment.courseVersion.course.title;
}
