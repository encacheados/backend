import { ReminderKind } from '../generated/prisma/client';
import { buildReminderMail } from './reminder-templates';

describe('buildReminderMail', () => {
  const data = {
    name: 'Ana',
    courseTitle: 'Trabajo en altura',
    dueAt: new Date('2026-11-27T02:30:00Z'),
    workspaceName: 'Minera Norte',
  };

  it('formatea el plazo en la zona horaria indicada', () => {
    const mail = buildReminderMail(ReminderKind.due_in_7_days, data, 'America/Santiago');

    expect(mail.subject).toBe('Tu curso "Trabajo en altura" vence en una semana');
    expect(mail.text).toContain('Hola Ana:');
    expect(mail.text).toContain(
      '"Trabajo en altura" de Minera Norte vence el 26 de noviembre de 2026',
    );
  });

  it('avisa a 1 día con su propio asunto', () => {
    expect(buildReminderMail(ReminderKind.due_in_1_day, data).subject).toBe(
      'Tu curso "Trabajo en altura" vence mañana',
    );
  });

  it('para vencido dice que no se puede rendir y que los materiales siguen disponibles', () => {
    const mail = buildReminderMail(ReminderKind.overdue, data);

    expect(mail.subject).toBe('Tu curso "Trabajo en altura" venció');
    expect(mail.text).toContain('venció el');
    expect(mail.text).toContain('Ya no puedes rendir la evaluación');
    expect(mail.text).toContain('los materiales siguen disponibles');
  });

  it('escapa el HTML de los datos', () => {
    const mail = buildReminderMail(ReminderKind.due_in_1_day, {
      ...data,
      name: '<b>Ana</b>',
      courseTitle: 'A & B',
    });

    expect(mail.html).toContain('Hola &lt;b&gt;Ana&lt;/b&gt;:');
    expect(mail.html).toContain('&quot;A &amp; B&quot;');
    expect(mail.html).not.toContain('<b>');
  });
});
