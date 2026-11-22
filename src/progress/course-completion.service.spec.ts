import { Test } from '@nestjs/testing';
import { issueCertificate } from '../certificates/certificate-issuer';
import { Prisma } from '../generated/prisma/client';
import { CourseCompletionService } from './course-completion.service';

jest.mock('../certificates/certificate-issuer');

describe('CourseCompletionService', () => {
  let service: CourseCompletionService;
  const tx = {
    $queryRaw: jest.fn(),
    courseAssignment: { findUniqueOrThrow: jest.fn(), updateMany: jest.fn() },
  };
  const client = tx as unknown as Prisma.TransactionClient;

  const assignmentId = BigInt(7);
  const now = new Date('2026-10-25T12:00:00Z');

  function progress({
    status = 'in_progress',
    completedModules = 2,
    totalModules = 2,
    questions = 0,
    passedAttempts = 0,
  }) {
    return {
      status,
      _count: { moduleProgress: completedModules, attempts: passedAttempts },
      courseVersion: { _count: { modules: totalModules, questions } },
    };
  }

  beforeAll(() => {
    jest.useFakeTimers({ now, doNotFake: ['nextTick', 'setImmediate'] });
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [CourseCompletionService],
    }).compile();
    service = moduleRef.get(CourseCompletionService);
  });

  it('bloquea la asignación con FOR NO KEY UPDATE antes de leer el avance', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(progress({}));

    await service.tryComplete(client, assignmentId);

    const [sqlParts, lockedId] = tx.$queryRaw.mock.calls[0];
    const [lockOrder] = tx.$queryRaw.mock.invocationCallOrder;
    const [readOrder] = tx.courseAssignment.findUniqueOrThrow.mock.invocationCallOrder;
    expect(sqlParts.join('?')).toBe(
      'SELECT 1 FROM course_assignments WHERE id = ? FOR NO KEY UPDATE',
    );
    expect(lockedId).toBe(assignmentId);
    expect(lockOrder).toBeLessThan(readOrder);
  });

  it('cuenta los módulos completados y los intentos aprobados de la asignación', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(progress({}));

    await service.tryComplete(client, assignmentId);

    expect(tx.courseAssignment.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: assignmentId },
      select: {
        status: true,
        _count: {
          select: {
            moduleProgress: { where: { completedAt: { not: null } } },
            attempts: { where: { passed: true } },
          },
        },
        courseVersion: { select: { _count: { select: { modules: true, questions: true } } } },
      },
    });
  });

  it('completa un curso sin preguntas cuando todos los módulos están completados', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(progress({}));

    await expect(service.tryComplete(client, assignmentId)).resolves.toMatchObject({ completed: true });
    expect(tx.courseAssignment.updateMany).toHaveBeenCalledWith({
      where: { id: assignmentId, status: { not: 'completed' } },
      data: { status: 'completed', completedAt: now },
    });
  });

  it('emite el certificado después de marcar el curso como completado', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(progress({}));

    await service.tryComplete(client, assignmentId);

    expect(issueCertificate).toHaveBeenCalledWith(client, assignmentId);
    expect(tx.courseAssignment.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(issueCertificate).mock.invocationCallOrder[0],
    );
  });

  it('no emite certificado si el curso no se completa', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(progress({ completedModules: 1 }));

    await service.tryComplete(client, assignmentId);

    expect(issueCertificate).not.toHaveBeenCalled();
  });

  it('completa un curso con preguntas si hay un intento aprobado', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(
      progress({ questions: 3, passedAttempts: 1 }),
    );

    await expect(service.tryComplete(client, assignmentId)).resolves.toMatchObject({ completed: true });
    expect(tx.courseAssignment.updateMany).toHaveBeenCalled();
  });

  it('no completa un curso con preguntas sin intento aprobado', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(progress({ questions: 3 }));

    await expect(service.tryComplete(client, assignmentId)).resolves.toMatchObject({ completed: false });
    expect(tx.courseAssignment.updateMany).not.toHaveBeenCalled();
  });

  it('no completa si falta algún módulo, aunque la evaluación esté aprobada', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(
      progress({ completedModules: 1, questions: 3, passedAttempts: 1 }),
    );

    await expect(service.tryComplete(client, assignmentId)).resolves.toMatchObject({ completed: false });
    expect(tx.courseAssignment.updateMany).not.toHaveBeenCalled();
  });

  it('devuelve los módulos que ya leyó, aunque el curso no se complete', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(
      progress({ completedModules: 1, totalModules: 4 }),
    );

    await expect(service.tryComplete(client, assignmentId)).resolves.toEqual({
      completed: false,
      completedModules: 1,
      totalModules: 4,
    });
  });

  it('no completa un curso sin módulos', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(
      progress({ completedModules: 0, totalModules: 0 }),
    );

    await expect(service.tryComplete(client, assignmentId)).resolves.toMatchObject({ completed: false });
    expect(tx.courseAssignment.updateMany).not.toHaveBeenCalled();
  });

  it('es idempotente: si ya estaba completado devuelve true sin escribir', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(progress({ status: 'completed' }));

    await expect(service.tryComplete(client, assignmentId)).resolves.toMatchObject({ completed: true });
    expect(tx.courseAssignment.updateMany).not.toHaveBeenCalled();
    expect(issueCertificate).not.toHaveBeenCalled();
  });
});
