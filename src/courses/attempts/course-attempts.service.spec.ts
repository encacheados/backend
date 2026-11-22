import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AssignmentStatus, UserRole } from '../../generated/prisma/client';
import { TENANT_PRISMA } from '../../prisma/tenant-prisma';
import { CourseAttemptsService } from './course-attempts.service';

describe('CourseAttemptsService', () => {
  let service: CourseAttemptsService;
  const tx = {
    evaluationAttempt: { create: jest.fn() },
    courseAssignment: { findUniqueOrThrow: jest.fn(), update: jest.fn() },
  };
  const tenantPrisma = {
    $transaction: jest.fn(),
    courseAssignment: { findMany: jest.fn() },
    courseVersion: { findUniqueOrThrow: jest.fn() },
  };

  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const assignmentId = BigInt(7);
  const past = new Date('2020-01-01T00:00:00Z');
  const future = new Date('2999-01-01T00:00:00Z');

  const assignment = (overrides: {
    status?: AssignmentStatus;
    attempts?: number;
    completedModules?: number;
    modules?: number;
    maxAttempts?: number | null;
    teamDueAts?: (Date | null)[];
  } = {}) => ({
    id: assignmentId,
    status: overrides.status ?? AssignmentStatus.pending,
    startedAt: null,
    completedAt: null,
    _count: { attempts: overrides.attempts ?? 0, moduleProgress: overrides.completedModules ?? 2 },
    courseVersion: {
      id: 'v-1',
      maxAttempts: overrides.maxAttempts === undefined ? 3 : overrides.maxAttempts,
      _count: { modules: overrides.modules ?? 2 },
      course: { id: courseId, title: 'Bases de datos' },
      teamCourses: (overrides.teamDueAts ?? [future]).map((dueAt) => ({ dueAt })),
    },
  });

  const questions = [
    {
      id: 'q-1',
      options: [
        { id: 'o-1a', isCorrect: false },
        { id: 'o-1b', isCorrect: true },
      ],
    },
    {
      id: 'q-2',
      options: [
        { id: 'o-2a', isCorrect: true },
        { id: 'o-2b', isCorrect: false },
      ],
    },
    {
      id: 'q-3',
      options: [
        { id: 'o-3a', isCorrect: true },
        { id: 'o-3b', isCorrect: false },
      ],
    },
  ];
  const allCorrect = [
    { questionId: 'q-1', optionId: 'o-1b' },
    { questionId: 'q-2', optionId: 'o-2a' },
    { questionId: 'q-3', optionId: 'o-3a' },
  ];
  const oneCorrect = [
    { questionId: 'q-1', optionId: 'o-1b' },
    { questionId: 'q-2', optionId: 'o-2b' },
    { questionId: 'q-3', optionId: 'o-3b' },
  ];

  const submit = (answers = allCorrect, role: UserRole = UserRole.collaborator) =>
    service.submit(userId, role, courseId, { answers });

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    );
    tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment()]);
    tenantPrisma.courseVersion.findUniqueOrThrow.mockResolvedValue({
      passingScore: '70',
      questions,
    });
    tx.evaluationAttempt.create.mockResolvedValue({ attemptNumber: 1 });
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue({
      status: AssignmentStatus.pending,
      startedAt: null,
    });
    const moduleRef = await Test.createTestingModule({
      providers: [CourseAttemptsService, { provide: TENANT_PRISMA, useValue: tenantPrisma }],
    }).compile();
    service = moduleRef.get(CourseAttemptsService);
  });

  describe('acceso', () => {
    it.each([UserRole.admin, UserRole.instructor])('responde 403 al rol %s', async (role) => {
      await expect(submit(allCorrect, role)).rejects.toThrow(
        new ForbiddenException('No tienes acceso a este curso'),
      );
      expect(tenantPrisma.courseAssignment.findMany).not.toHaveBeenCalled();
    });

    it('responde 403 si el colaborador no tiene el curso asignado', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([]);

      await expect(submit()).rejects.toThrow(new ForbiddenException('No tienes acceso a este curso'));
      expect(tenantPrisma.courseAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId, courseVersion: { courseId } } }),
      );
    });

    it('responde 403 si ya no está en un equipo que tenga el curso', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([assignment({ teamDueAts: [] })]);

      await expect(submit()).rejects.toThrow(
        new ForbiddenException('Ya no tienes acceso a este curso'),
      );
    });
  });

  describe('cuándo se puede rendir', () => {
    it.each([
      [
        'ya aprobó',
        assignment({ status: AssignmentStatus.completed }),
        'Ya aprobaste la evaluación de este curso',
      ],
      [
        'el plazo venció',
        assignment({ teamDueAts: [past] }),
        'El plazo del curso venció; ya no puedes rendir la evaluación',
      ],
      [
        'no le quedan intentos',
        assignment({ attempts: 3, maxAttempts: 3 }),
        'No te quedan intentos para rendir la evaluación',
      ],
      [
        'le faltan módulos',
        assignment({ completedModules: 1, modules: 2 }),
        'Debes completar todos los módulos antes de rendir la evaluación',
      ],
    ])('responde 409 si %s, sin crear el intento', async (_case, row, message) => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([row]);

      await expect(submit()).rejects.toThrow(new ConflictException(message));
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('sin límite de intentos puede seguir rindiendo', async () => {
      tenantPrisma.courseAssignment.findMany.mockResolvedValue([
        assignment({ attempts: 10, maxAttempts: null }),
      ]);
      tx.evaluationAttempt.create.mockResolvedValue({ attemptNumber: 11 });

      await expect(submit()).resolves.toMatchObject({ attemptNumber: 11, attemptsLeft: null });
    });
  });

  describe('respuestas', () => {
    it.each([
      ['falta una pregunta', allCorrect.slice(0, 2)],
      ['responde una pregunta ajena', [...allCorrect.slice(0, 2), { questionId: 'q-9', optionId: 'o-3a' }]],
    ])('responde 400 si %s', async (_case, answers) => {
      await expect(submit(answers)).rejects.toThrow(
        new BadRequestException('Debes responder cada pregunta de la evaluación exactamente una vez'),
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('responde 400 si la alternativa es de otra pregunta', async () => {
      const answers = [...allCorrect.slice(0, 2), { questionId: 'q-3', optionId: 'o-1b' }];

      await expect(submit(answers)).rejects.toThrow(
        new BadRequestException('La alternativa o-1b no es de la pregunta q-3'),
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('corrige con la versión asignada y redondea el puntaje a 2 decimales', async () => {
      const result = await submit(oneCorrect);

      expect(tenantPrisma.courseVersion.findUniqueOrThrow).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'v-1' } }),
      );
      expect(result).toEqual({
        attemptNumber: 1,
        score: 33.33,
        passed: false,
        passingScore: 70,
        attemptsLeft: 2,
      });
    });
  });

  describe('al guardar el intento', () => {
    it('si aprueba, guarda el intento y completa la asignación', async () => {
      const result = await submit();

      expect(result).toEqual({
        attemptNumber: 1,
        score: 100,
        passed: true,
        passingScore: 70,
        attemptsLeft: 2,
      });
      expect(tx.evaluationAttempt.create).toHaveBeenCalledWith({
        data: {
          assignmentId,
          startedAt: expect.any(Date),
          submittedAt: expect.any(Date),
          score: 100,
          passed: true,
        },
        select: { attemptNumber: true },
      });
      const { data } = tx.courseAssignment.update.mock.calls[0][0];
      expect(tx.courseAssignment.update).toHaveBeenCalledWith({
        where: { id: assignmentId },
        data: {
          startedAt: expect.any(Date),
          status: AssignmentStatus.completed,
          completedAt: expect.any(Date),
        },
      });
      expect(data.completedAt).toBe(data.startedAt);
    });

    it('aprueba justo con el puntaje mínimo', async () => {
      tenantPrisma.courseVersion.findUniqueOrThrow.mockResolvedValue({
        passingScore: '33.33',
        questions,
      });

      await expect(submit(oneCorrect)).resolves.toMatchObject({ score: 33.33, passed: true });
    });

    it('si reprueba su primer intento, la asignación pasa a in_progress', async () => {
      await submit(oneCorrect);

      expect(tx.courseAssignment.update).toHaveBeenCalledWith({
        where: { id: assignmentId },
        data: { startedAt: expect.any(Date), status: AssignmentStatus.in_progress },
      });
    });

    it('si reprueba de nuevo, conserva startedAt y el estado', async () => {
      const startedAt = new Date('2026-11-01T10:00:00Z');
      tx.courseAssignment.findUniqueOrThrow.mockResolvedValue({
        status: AssignmentStatus.in_progress,
        startedAt,
      });

      await submit(oneCorrect);

      expect(tx.courseAssignment.update).toHaveBeenCalledWith({
        where: { id: assignmentId },
        data: { startedAt },
      });
    });

    it.each([
      [
        'otro envío ya aprobó',
        { status: AssignmentStatus.completed, startedAt: past },
        1,
        'Ya aprobaste la evaluación de este curso',
      ],
      [
        'otro envío usó el último intento',
        { status: AssignmentStatus.in_progress, startedAt: past },
        4,
        'No te quedan intentos para rendir la evaluación',
      ],
    ])('responde 409 sin actualizar la asignación si %s al mismo tiempo', async (_case, current, attemptNumber, message) => {
      tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(current);
      tx.evaluationAttempt.create.mockResolvedValue({ attemptNumber });

      await expect(submit()).rejects.toThrow(new ConflictException(message));
      expect(tx.courseAssignment.update).not.toHaveBeenCalled();
    });
  });
});
