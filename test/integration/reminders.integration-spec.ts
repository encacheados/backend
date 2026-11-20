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
});
