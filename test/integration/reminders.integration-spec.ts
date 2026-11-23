import { ScheduleModule } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { ReminderKind, UserStatus } from '../../src/generated/prisma/client';
import { LogMailService } from '../../src/mail/log-mail.service';
import { MailService } from '../../src/mail/mail.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { RemindersModule } from '../../src/reminders/reminders.module';
import { RemindersService } from '../../src/reminders/reminders.service';
import {
  TenantFixtures,
  createTenantFixtures,
  deleteTenantFixtures,
  randomUserData,
} from '../support/tenant-fixtures';

const HOUR_MS = 3_600_000;

// Requiere Postgres con las migraciones aplicadas (npm run db:up && npm run db:deploy).
describe('Recordatorios por correo (integración con DB)', () => {
  let prisma: PrismaService;
  let reminders: RemindersService;
  let mail: LogMailService;
  let data: TenantFixtures;

  const inHours = (hours: number) => new Date(Date.now() + hours * HOUR_MS);

  const adminOf = (workspaceId: string) =>
    workspaceId === data.workspaceA ? data.adminA : data.adminB;

  const createMember = async (workspaceIds: string[]) => {
    const user = await prisma.user.create({
      data: {
        ...randomUserData(),
        passHash: 'no-se-usa',
        memberships: { create: workspaceIds.map((workspaceId) => ({ workspaceId })) },
      },
    });
    return { id: user.id, email: user.email };
  };

  const createTeam = async (workspaceId: string, memberIds: string[]) => {
    const team = await prisma.team.create({
      data: { name: `Equipo ${randomUserData().name}`, workspaceId },
    });
    await prisma.teamUser.createMany({
      data: memberIds.map((userId) => ({ teamId: team.id, userId, workspaceId })),
    });
    return team.id;
  };

  const createCourseVersion = async (workspaceId: string) => {
    const course = await prisma.course.create({
      data: {
        title: `Curso ${randomUserData().name}`,
        workspaceId,
        versions: { create: { status: 'published', publishedAt: new Date() } },
      },
      select: { versions: { select: { id: true } } },
    });
    return course.versions[0].id;
  };

  const assignToTeam = (
    workspaceId: string,
    teamId: string,
    courseVersionId: string,
    dueAt: Date | null,
  ) =>
    prisma.teamCourse.create({
      data: { workspaceId, teamId, courseVersionId, dueAt, assignedBy: adminOf(workspaceId) },
    });

  const createAssignment = async (workspaceId: string, userId: string, courseVersionId: string) => {
    const assignment = await prisma.courseAssignment.create({
      data: { workspaceId, userId, courseVersionId, assignedBy: adminOf(workspaceId) },
    });
    return assignment.id;
  };

  const createDueCourse = async (workspaceId: string, userId: string, dueAt = inHours(12)) => {
    const teamId = await createTeam(workspaceId, [userId]);
    const courseVersionId = await createCourseVersion(workspaceId);
    await assignToTeam(workspaceId, teamId, courseVersionId, dueAt);
    const assignmentId = await createAssignment(workspaceId, userId, courseVersionId);
    return { teamId, courseVersionId, assignmentId };
  };

  const mailsTo = (email: string) => mail.sent.filter(({ to }) => to === email);

  const courseTitleOf = async (courseVersionId: string) => {
    const version = await prisma.courseVersion.findUniqueOrThrow({
      where: { id: courseVersionId },
      select: { course: { select: { title: true } } },
    });
    return version.course.title;
  };

  const createDueCourses = async (workspaceId: string, userId: string, count: number) => {
    const titles: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const { courseVersionId } = await createDueCourse(workspaceId, userId);
      titles.push(await courseTitleOf(courseVersionId));
    }
    return titles;
  };

  const deliveriesOf = (userId: string) =>
    prisma.reminderDelivery.findMany({
      where: { userId },
      select: { workspaceId: true, kind: true, dueAt: true },
      orderBy: { sentAt: 'asc' },
    });

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    process.env.MAIL_DRIVER = 'log';
    const moduleRef = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot(), RemindersModule],
    }).compile();
    prisma = moduleRef.get(PrismaService);
    reminders = moduleRef.get(RemindersService);
    mail = moduleRef.get(MailService) as LogMailService;
    data = await createTenantFixtures(prisma);
  });

  afterAll(async () => {
    if (data) await deleteTenantFixtures(prisma, data);
    await prisma.$disconnect();
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    mail.clear();
  });

  it('dos corridas seguidas envían un solo correo', async () => {
    const ana = await createMember([data.workspaceA]);
    await createDueCourse(data.workspaceA, ana.id);

    await reminders.runOnce();
    await reminders.runOnce();

    expect(mailsTo(ana.email)).toHaveLength(1);
    await expect(deliveriesOf(ana.id)).resolves.toEqual([
      expect.objectContaining({ kind: ReminderKind.due_in_1_day }),
    ]);
  });

  it('un usuario desactivado no recibe correos de ese workspace, pero sí del otro', async () => {
    const bea = await createMember([data.workspaceA, data.workspaceB]);
    await createDueCourse(data.workspaceA, bea.id);
    await createDueCourse(data.workspaceB, bea.id);
    await prisma.userWorkspace.update({
      where: { userId_workspaceId: { userId: bea.id, workspaceId: data.workspaceA } },
      data: { status: UserStatus.inactive, deactivatedAt: new Date() },
    });

    await reminders.runOnce();

    expect(mailsTo(bea.email)).toHaveLength(1);
    await expect(deliveriesOf(bea.id)).resolves.toEqual([
      expect.objectContaining({ workspaceId: data.workspaceB }),
    ]);
  });

  it('un curso que llega por dos equipos genera un solo correo', async () => {
    const carla = await createMember([data.workspaceA]);
    const { courseVersionId } = await createDueCourse(data.workspaceA, carla.id);
    const otherTeam = await createTeam(data.workspaceA, [carla.id]);
    await assignToTeam(data.workspaceA, otherTeam, courseVersionId, inHours(12));

    await reminders.runOnce();

    expect(mailsTo(carla.email)).toHaveLength(1);
  });

  it('un colaborador revocado no recibe nada', async () => {
    const dani = await createMember([data.workspaceA]);
    const { teamId } = await createDueCourse(data.workspaceA, dani.id);
    await prisma.teamUser.updateMany({
      where: { teamId, userId: dani.id },
      data: { leftAt: new Date() },
    });

    await reminders.runOnce();

    expect(mailsTo(dani.email)).toHaveLength(0);
    await expect(deliveriesOf(dani.id)).resolves.toEqual([]);
  });

  it('si cambia el plazo se envía un aviso nuevo', async () => {
    const eli = await createMember([data.workspaceA]);
    const { teamId, courseVersionId } = await createDueCourse(data.workspaceA, eli.id, inHours(12));
    await reminders.runOnce();

    const newDueAt = inHours(20);
    await prisma.teamCourse.update({
      where: { teamId_courseVersionId: { teamId, courseVersionId } },
      data: { dueAt: newDueAt },
    });
    await reminders.runOnce();

    expect(mailsTo(eli.email)).toHaveLength(2);
    const deliveries = await deliveriesOf(eli.id);
    expect(deliveries.map(({ dueAt }) => dueAt)).toEqual([expect.any(Date), newDueAt]);
  });

  describe('resumen por persona', () => {
    it('tres cursos generan un correo y la segunda corrida no envía nada', async () => {
      const fran = await createMember([data.workspaceA]);
      const titles = await createDueCourses(data.workspaceA, fran.id, 3);

      await reminders.runOnce();
      await reminders.runOnce();

      const mails = mailsTo(fran.email);
      expect(mails).toHaveLength(1);
      expect(mails[0].subject).toContain('Tienes 3 cursos por vencer');
      titles.forEach((title) => expect(mails[0].text).toContain(title));
      await expect(deliveriesOf(fran.id)).resolves.toHaveLength(3);
    });

    it('si después aparece un curso nuevo, el correo incluye solo ese curso', async () => {
      const gabi = await createMember([data.workspaceA]);
      const [firstTitle] = await createDueCourses(data.workspaceA, gabi.id, 1);
      await reminders.runOnce();
      mail.clear();

      const [newTitle] = await createDueCourses(data.workspaceA, gabi.id, 1);
      await reminders.runOnce();

      const mails = mailsTo(gabi.email);
      expect(mails).toHaveLength(1);
      expect(mails[0].subject).toContain(newTitle);
      expect(mails[0].text).not.toContain(firstTitle);
    });

    it('un curso ya avisado no se repite en el resumen siguiente', async () => {
      const hugo = await createMember([data.workspaceA]);
      const [notifiedTitle] = await createDueCourses(data.workspaceA, hugo.id, 1);
      await reminders.runOnce();
      mail.clear();

      const newTitles = await createDueCourses(data.workspaceA, hugo.id, 2);
      await reminders.runOnce();

      const mails = mailsTo(hugo.email);
      expect(mails).toHaveLength(1);
      expect(mails[0].subject).toContain('Tienes 2 cursos por vencer');
      newTitles.forEach((title) => expect(mails[0].text).toContain(title));
      expect(mails[0].text).not.toContain(notifiedTitle);
    });

    it('cursos en dos workspaces generan dos correos', async () => {
      const ines = await createMember([data.workspaceA, data.workspaceB]);
      const [titleA] = await createDueCourses(data.workspaceA, ines.id, 1);
      const [titleB] = await createDueCourses(data.workspaceB, ines.id, 1);

      await reminders.runOnce();

      const mails = mailsTo(ines.email);
      expect(mails).toHaveLength(2);
      expect(mails.some(({ text }) => text.includes(titleA) && text.includes(titleB))).toBe(false);
    });

    it('si falla el envío, la siguiente corrida reintenta el resumen completo', async () => {
      const javi = await createMember([data.workspaceA]);
      const titles = await createDueCourses(data.workspaceA, javi.id, 2);
      const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const originalSend = mail.send.bind(mail);
      const send = jest.spyOn(mail, 'send').mockImplementation(async (message) => {
        if (message.to === javi.email) throw new Error('SMTP caído');
        await originalSend(message);
      });

      await reminders.runOnce();

      send.mockRestore();
      errorLog.mockRestore();
      expect(mailsTo(javi.email)).toHaveLength(0);
      await expect(deliveriesOf(javi.id)).resolves.toEqual([]);

      await reminders.runOnce();

      const mails = mailsTo(javi.email);
      expect(mails).toHaveLength(1);
      expect(mails[0].subject).toContain('Tienes 2 cursos por vencer');
      titles.forEach((title) => expect(mails[0].text).toContain(title));
      await expect(deliveriesOf(javi.id)).resolves.toHaveLength(2);
    });
  });
});
