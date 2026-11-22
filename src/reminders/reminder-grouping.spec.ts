import { ReminderKind, UserStatus } from '../generated/prisma/client';
import { groupRemindersByRecipient } from './reminder-grouping';
import { PendingReminder } from './reminder.types';

describe('groupRemindersByRecipient', () => {
  const earlier = new Date('2026-11-22T12:00:00Z');
  const later = new Date('2026-11-25T12:00:00Z');

  const buildReminder = (
    workspaceId: string,
    userId: string,
    title: string,
    dueAt: Date,
  ): PendingReminder =>
    ({
      workspace: { id: workspaceId, name: `Workspace ${workspaceId}` },
      recipient: {
        userId,
        status: UserStatus.active,
        user: { name: userId, email: `${userId}@trace.test` },
      },
      assignment: { courseVersion: { course: { title } } },
      kind: ReminderKind.due_in_7_days,
      dueAt,
    }) as PendingReminder;

  const titles = (reminders: PendingReminder[]) =>
    reminders.map(({ assignment }) => assignment.courseVersion.course.title);

  it('sin avisos no genera grupos', () => {
    expect(groupRemindersByRecipient([])).toEqual([]);
  });

  it('junta los cursos de una persona en un solo grupo', () => {
    const groups = groupRemindersByRecipient([
      buildReminder('ws-1', 'ana', 'Altura', earlier),
      buildReminder('ws-1', 'ana', 'Extintores', later),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].workspace.id).toBe('ws-1');
    expect(groups[0].recipient.userId).toBe('ana');
    expect(titles(groups[0].reminders)).toEqual(['Altura', 'Extintores']);
  });

  it('separa a dos personas del mismo workspace', () => {
    const groups = groupRemindersByRecipient([
      buildReminder('ws-1', 'ana', 'Altura', earlier),
      buildReminder('ws-1', 'bea', 'Altura', earlier),
    ]);

    expect(groups.map(({ recipient }) => recipient.userId)).toEqual(['ana', 'bea']);
  });

  it('separa a la misma persona en dos workspaces', () => {
    const groups = groupRemindersByRecipient([
      buildReminder('ws-1', 'ana', 'Altura', earlier),
      buildReminder('ws-2', 'ana', 'Extintores', later),
    ]);

    expect(groups.map(({ workspace }) => workspace.id)).toEqual(['ws-1', 'ws-2']);
  });

  it('ordena los cursos por fecha de vencimiento', () => {
    const [group] = groupRemindersByRecipient([
      buildReminder('ws-1', 'ana', 'Altura', later),
      buildReminder('ws-1', 'ana', 'Extintores', earlier),
    ]);

    expect(titles(group.reminders)).toEqual(['Extintores', 'Altura']);
  });

  it('con la misma fecha ordena por título en español', () => {
    const [group] = groupRemindersByRecipient([
      buildReminder('ws-1', 'ana', 'Zanjas', earlier),
      buildReminder('ws-1', 'ana', 'Ética', earlier),
      buildReminder('ws-1', 'ana', 'Altura', earlier),
    ]);

    expect(titles(group.reminders)).toEqual(['Altura', 'Ética', 'Zanjas']);
  });

  it('no modifica la lista recibida', () => {
    const reminders = [
      buildReminder('ws-1', 'ana', 'Altura', later),
      buildReminder('ws-1', 'ana', 'Extintores', earlier),
    ];

    groupRemindersByRecipient(reminders);

    expect(titles(reminders)).toEqual(['Altura', 'Extintores']);
  });
});
