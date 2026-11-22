import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AssignmentStatus, UserStatus } from '../generated/prisma/client';
import { LogMailService } from '../mail/log-mail.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { RemindersService } from './reminders.service';

describe('RemindersService', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  const inOneDay = new Date('2026-11-21T10:00:00Z');
  const inThreeDays = new Date('2026-11-23T10:00:00Z');
  const prisma = {
    workspace: { findMany: jest.fn() },
    userWorkspace: { findMany: jest.fn() },
    courseAssignment: { findMany: jest.fn() },
    reminderDelivery: { createManyAndReturn: jest.fn(), deleteMany: jest.fn() },
  };
  let mail: LogMailService;
  let service: RemindersService;

  const member = (userId: string) => ({
    userId,
    status: UserStatus.active,
    user: { name: userId, email: `${userId}@trace.test` },
  });

  const assignmentRow = (
    id: bigint,
    dueAt: Date | null,
    title = 'Trabajo en altura',
    teams = 1,
  ) => ({
    id,
    status: AssignmentStatus.in_progress,
    startedAt: null,
    completedAt: null,
    _count: { attempts: 0, moduleProgress: 0 },
    courseVersion: {
      id: `version-${id}`,
      maxAttempts: null,
      _count: { modules: 2 },
      course: { id: `course-${id}`, title },
      teamCourses: Array.from({ length: teams }, () => ({
        dueAt,
        team: { id: 'team-1', name: 'Norte' },
      })),
    },
  });

  const claimAll = ({ data }: { data: { assignmentId: bigint }[] }) =>
    Promise.resolve(data.map(({ assignmentId }) => ({ id: assignmentId + 100n, assignmentId })));

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    prisma.workspace.findMany.mockResolvedValue([{ id: 'ws-1', name: 'Minera Norte' }]);
    prisma.userWorkspace.findMany.mockResolvedValue([member('ana')]);
    prisma.courseAssignment.findMany.mockResolvedValue([assignmentRow(1n, inOneDay)]);
    prisma.reminderDelivery.createManyAndReturn.mockImplementation(claimAll);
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

    expect(prisma.reminderDelivery.createManyAndReturn).toHaveBeenCalledWith({
      data: [
        {
          workspaceId: 'ws-1',
          userId: 'ana',
          assignmentId: 1n,
          kind: 'due_in_1_day',
          dueAt: inOneDay,
        },
      ],
      skipDuplicates: true,
      select: { id: true, assignmentId: true },
    });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({
      to: 'ana@trace.test',
      subject: expect.stringContaining('Queda menos de un día: tu curso "Trabajo en altura"'),
    });
  });

  it('junta los cursos de una persona en un solo correo, por fecha', async () => {
    prisma.courseAssignment.findMany.mockResolvedValue([
      assignmentRow(1n, inThreeDays, 'Extintores'),
      assignmentRow(2n, inOneDay, 'Altura'),
    ]);

    await expect(service.runOnce(now)).resolves.toEqual({ sent: 1, skipped: 0, failed: 0 });

    expect(prisma.reminderDelivery.createManyAndReturn).toHaveBeenCalledTimes(1);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].subject).toContain('Tienes 2 cursos por vencer');
    expect(mail.sent[0].text.indexOf('"Altura"')).toBeLessThan(
      mail.sent[0].text.indexOf('"Extintores"'),
    );
  });

  it('envía un correo por persona', async () => {
    prisma.userWorkspace.findMany.mockResolvedValue([member('ana'), member('bea')]);

    await expect(service.runOnce(now)).resolves.toEqual({ sent: 2, skipped: 0, failed: 0 });

    expect(mail.sent.map(({ to }) => to)).toEqual(['ana@trace.test', 'bea@trace.test']);
  });

  it('envía un correo por workspace a la misma persona', async () => {
    prisma.workspace.findMany.mockResolvedValue([
      { id: 'ws-1', name: 'Minera Norte' },
      { id: 'ws-2', name: 'Minera Sur' },
    ]);

    await expect(service.runOnce(now)).resolves.toEqual({ sent: 2, skipped: 0, failed: 0 });

    expect(mail.sent).toHaveLength(2);
  });

  it('omite el correo si todos los avisos ya se habían enviado', async () => {
    prisma.courseAssignment.findMany.mockResolvedValue([
      assignmentRow(1n, inOneDay, 'Altura'),
      assignmentRow(2n, inThreeDays, 'Extintores'),
    ]);
    prisma.reminderDelivery.createManyAndReturn.mockResolvedValue([]);

    await expect(service.runOnce(now)).resolves.toEqual({ sent: 0, skipped: 2, failed: 0 });
    expect(mail.sent).toHaveLength(0);
  });

  it('el correo incluye solo los cursos que no se habían avisado', async () => {
    prisma.courseAssignment.findMany.mockResolvedValue([
      assignmentRow(1n, inOneDay, 'Altura'),
      assignmentRow(2n, inThreeDays, 'Extintores'),
    ]);
    prisma.reminderDelivery.createManyAndReturn.mockResolvedValue([{ id: 11n, assignmentId: 2n }]);

    await expect(service.runOnce(now)).resolves.toEqual({ sent: 1, skipped: 1, failed: 0 });

    expect(mail.sent[0].subject).toContain('Tu curso "Extintores"');
    expect(mail.sent[0].text).not.toContain('Altura');
  });

  it('no reclama nada si no toca aviso', async () => {
    prisma.courseAssignment.findMany.mockResolvedValue([
      assignmentRow(1n, null),
      assignmentRow(2n, inOneDay, 'Sin equipo', 0),
    ]);

    await expect(service.runOnce(now)).resolves.toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(prisma.reminderDelivery.createManyAndReturn).not.toHaveBeenCalled();
  });

  it('si el envío falla libera todo el grupo y sigue con la siguiente persona', async () => {
    prisma.userWorkspace.findMany.mockResolvedValue([member('ana'), member('bea')]);
    prisma.courseAssignment.findMany
      .mockResolvedValueOnce([
        assignmentRow(1n, inOneDay, 'Altura'),
        assignmentRow(2n, inThreeDays, 'Extintores'),
      ])
      .mockResolvedValueOnce([assignmentRow(3n, inOneDay)]);
    const send = jest.spyOn(mail, 'send').mockRejectedValueOnce(new Error('SMTP caído'));

    await expect(service.runOnce(now)).resolves.toEqual({ sent: 1, skipped: 0, failed: 1 });

    expect(prisma.reminderDelivery.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [101n, 102n] } },
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('propaga los errores de base de datos al reclamar', async () => {
    const error = new Error('conexión perdida');
    prisma.reminderDelivery.createManyAndReturn.mockRejectedValue(error);

    await expect(service.runOnce(now)).rejects.toBe(error);
  });
});
