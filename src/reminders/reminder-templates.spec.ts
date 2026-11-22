import { ReminderKind } from '../generated/prisma/client';
import { buildReminderMail } from './reminder-templates';
import { ReminderMailCourse } from './reminder.types';

describe('buildReminderMail', () => {
  const altura: ReminderMailCourse = {
    kind: ReminderKind.due_in_7_days,
    courseTitle: 'Trabajo en altura',
    dueAt: new Date('2026-11-27T02:30:00Z'),
  };
  const extintores: ReminderMailCourse = {
    kind: ReminderKind.due_in_7_days,
    courseTitle: 'Uso de extintores',
    dueAt: new Date('2026-11-29T02:30:00Z'),
  };

  const buildMail = (courses: ReminderMailCourse[], name = 'Ana') =>
    buildReminderMail({ name, workspaceName: 'Minera Norte', courses }, 'America/Santiago');

  describe('con un curso', () => {
    it('formatea el plazo en la zona horaria indicada', () => {
      const mail = buildMail([altura]);

      expect(mail.subject).toContain(
        'Tu curso "Trabajo en altura" vence el 26 de noviembre de 2026',
      );
      expect(mail.text).toContain('Hola Ana:');
      expect(mail.text).toContain(
        '"Trabajo en altura" de Minera Norte vence el 26 de noviembre de 2026',
      );
      expect(mail.text).toContain('Complétalo antes de esa fecha');
    });

    it('el aviso de 1 día indica la urgencia y la fecha', () => {
      const mail = buildMail([{ ...altura, kind: ReminderKind.due_in_1_day }]);

      expect(mail.subject).toContain(
        'Queda menos de un día: tu curso "Trabajo en altura" vence el 26 de noviembre de 2026',
      );
    });

    it('no usa lista en el HTML', () => {
      expect(buildMail([altura]).html).not.toContain('<ul>');
    });
  });

  describe('con varios cursos', () => {
    it('indica la cantidad y la primera fecha en el asunto', () => {
      const mail = buildMail([altura, extintores]);

      expect(mail.subject).toContain(
        'Tienes 2 cursos por vencer, el primero el 26 de noviembre de 2026',
      );
    });

    it('lista cada curso con su fecha en el texto', () => {
      const { text } = buildMail([altura, extintores]);

      expect(text).toContain('Hola Ana:');
      expect(text).toContain('Estos cursos de Minera Norte están por vencer:');
      expect(text).toContain('- "Trabajo en altura": vence el 26 de noviembre de 2026');
      expect(text).toContain('- "Uso de extintores": vence el 28 de noviembre de 2026');
      expect(text).toContain('Complétalos antes de esas fechas');
    });

    it('marca solo los cursos a los que les queda menos de un día', () => {
      const { text } = buildMail([{ ...altura, kind: ReminderKind.due_in_1_day }, extintores]);
      const [urgent, regular] = text.split('\n').filter((line) => line.startsWith('- '));

      expect(urgent).toContain('(queda menos de un día)');
      expect(regular).not.toContain('(queda menos de un día)');
    });

    it('arma una lista HTML con un elemento por curso', () => {
      const { html } = buildMail([altura, extintores]);

      expect(html).toContain('<ul>');
      expect(html?.match(/<li>/g)).toHaveLength(2);
    });
  });

  it('escapa el HTML de los datos con un curso', () => {
    const mail = buildMail(
      [{ ...altura, kind: ReminderKind.due_in_1_day, courseTitle: 'A & B' }],
      '<b>Ana</b>',
    );

    expect(mail.html).toContain('Hola &lt;b&gt;Ana&lt;/b&gt;:');
    expect(mail.html).toContain('&quot;A &amp; B&quot;');
    expect(mail.html).not.toContain('<b>');
  });

  it('escapa el HTML de los datos con varios cursos', () => {
    const { html } = buildMail([{ ...altura, courseTitle: '<script>x</script>' }, extintores]);

    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(html).not.toContain('<script>');
  });
});
