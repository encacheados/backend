import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AssignmentStatus, Prisma, UserStatus } from '../generated/prisma/client';
import { LogMailService } from '../mail/log-mail.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { RemindersService } from './reminders.service';

describe('RemindersService', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const inOneDay = new Date('2026-11-21T10:00:00Z');
  const prisma = {
    workspace: { findMany: jest.fn() },
    userWorkspace: { findMany: jest.fn() },
    courseAssignment: { findMany: jest.fn() },
    reminderDelivery: { create: jest.fn(), delete: jest.fn() },
  };
  let mail: LogMailService;
  let service: RemindersService;

  const assignmentRow = (id: bigint, dueAt: Date | null, teams = 1) => ({
    id,
    status: AssignmentStatus.in_progress,
    startedAt: null,
    completedAt: null,
    _count: { attempts: 0, moduleProgress: 0 },
    courseVersion: {
      id: 'version-1',
      maxAttempts: null,
      _count: { modules: 2 },
      course: { id: 'course-1', title: 'Trabajo en altura' },
      teamCourses: Array.from({ length: teams }, () => ({
        dueAt,
        team: { id: 'team-1', name: 'Norte' },
      })),
    },
  });

  const uniqueViolation = () =>
    new Prisma.PrismaClientKnownRequestError('duplicado', {
      code: 'P2002',
      clientVersion: 'test',
    });

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    prisma.workspace.findMany.mockResolvedValue([{ id: 'ws-1', name: 'Minera Norte' }]);
    prisma.userWorkspace.findMany.mockResolvedValue([
      { userId: 'ana', status: UserStatus.active, user: { name: 'Ana', email: 'ana@trace.test' } },
    ]);
    prisma.courseAssignment.findMany.mockResolvedValue([assignmentRow(1n, inOneDay)]);
    prisma.reminderDelivery.create.mockResolvedValue({ id: 10n });
    mail = new LogMailService();
    const moduleRef = await Test.createTestingModule({
      providers: [
        RemindersService,
        { provide: PrismaService, useValue: prisma },
        { provide: MailService, useValue: mail },
      ],
    }).compile();
    service = moduleRef.get(RemindersService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('filtra miembros activos y asignaciones abiertas por workspace', async () => {
    await service.runOnce(now);

    expect(prisma.userWorkspace.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: 'ws-1', status: UserStatus.active } }),
    );
    expect(prisma.courseAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          workspaceId: 'ws-1',
          userId: 'ana',
          status: { not: AssignmentStatus.completed },
        },
      }),
    );
  });

  it('reclama el aviso y envía el correo', async () => {
    await expect(service.runOnce(now)).resolves.toEqual({ sent: 1, skipped: 0, failed: 0 });

    expect(prisma.reminderDelivery.create).toHaveBeenCalledWith({
      data: {
        workspaceId: 'ws-1',
        userId: 'ana',
        assignmentId: 1n,
        kind: 'due_in_1_day',
        dueAt: inOneDay,
      },
      select: { id: true },
    });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({
      to: 'ana@trace.test',
      subject: expect.stringContaining('Queda menos de un día: tu curso "Trabajo en altura"'),
    });
  });

  it('omite el aviso que ya se había enviado', async () => {
    prisma.reminderDelivery.create.mockRejectedValue(uniqueViolation());

    await expect(service.runOnce(now)).resolves.toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(mail.sent).toHaveLength(0);
  });

  it('no reclama nada si no toca aviso', async () => {
    prisma.courseAssignment.findMany.mockResolvedValue([
      assignmentRow(1n, null),
      assignmentRow(2n, inOneDay, 0),
    ]);

    await expect(service.runOnce(now)).resolves.toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(prisma.reminderDelivery.create).not.toHaveBeenCalled();
  });

  it('si el envío falla libera el aviso para reintentarlo y sigue con el resto', async () => {
    prisma.courseAssignment.findMany.mockResolvedValue([
      assignmentRow(1n, inOneDay),
      assignmentRow(2n, inOneDay),
    ]);
    prisma.reminderDelivery.create
      .mockResolvedValueOnce({ id: 10n })
      .mockResolvedValueOnce({ id: 11n });
    jest.spyOn(mail, 'send').mockRejectedValueOnce(new Error('SMTP caído'));

    await expect(service.runOnce(now)).resolves.toEqual({ sent: 1, skipped: 0, failed: 1 });
    expect(prisma.reminderDelivery.delete).toHaveBeenCalledWith({ where: { id: 10n } });
  });

  it('propaga los errores de base de datos que no son duplicados', async () => {
    const error = new Error('conexión perdida');
    prisma.reminderDelivery.create.mockRejectedValue(error);

    await expect(service.runOnce(now)).rejects.toBe(error);
  });
});
