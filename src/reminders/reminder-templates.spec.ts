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

    expect(mail.subject).toContain('Tu curso "Trabajo en altura" vence el 26 de noviembre de 2026');
    expect(mail.text).toContain('Hola Ana:');
    expect(mail.text).toContain(
      '"Trabajo en altura" de Minera Norte vence el 26 de noviembre de 2026',
    );
  });

  it('el aviso de 1 día indica la urgencia y la fecha', () => {
    expect(buildReminderMail(ReminderKind.due_in_1_day, data).subject).toContain(
      'Queda menos de un día: tu curso "Trabajo en altura" vence el 26 de noviembre de 2026',
    );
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
