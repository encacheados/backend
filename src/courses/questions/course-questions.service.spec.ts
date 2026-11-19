import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, UserRole } from '../../generated/prisma/client';
import { TENANT_PRISMA } from '../../prisma/tenant-prisma';
import { CourseAccessService } from '../access/course-access.service';
import { CourseQuestionsService } from './course-questions.service';

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('error', { code, clientVersion: 'test' });
}

describe('CourseQuestionsService', () => {
  let service: CourseQuestionsService;
  const tx = {
    question: { aggregate: jest.fn(), create: jest.fn(), delete: jest.fn() },
    questionOption: { deleteMany: jest.fn() },
    course: { findUniqueOrThrow: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const tenantPrisma = {
    $transaction: jest.fn(),
    question: { findMany: jest.fn(), findFirst: jest.fn() },
  };
  const courseAccess = { resolveReadable: jest.fn(), findDraft: jest.fn() };

  const workspaceId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const courseId = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
  const userId = '3f1c2a4e-8b7d-4c6e-9a1f-2b3c4d5e6f70';
  const questionId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  const draft = { id: 'v-2' };
  const stored = {
    id: questionId,
    prompt: 'Which SQL clause filters grouped rows?',
    position: 1,
    options: [
      { id: 'o-1', content: 'WHERE', isCorrect: false },
      { id: 'o-2', content: 'HAVING', isCorrect: true },
    ],
  };
  const dto = {
    prompt: stored.prompt,
    options: [
      { content: 'WHERE', isCorrect: false },
      { content: 'HAVING', isCorrect: true },
      { content: 'ORDER BY', isCorrect: false },
    ],
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    tenantPrisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    );
    courseAccess.findDraft.mockResolvedValue(draft);
    tx.course.findUniqueOrThrow.mockResolvedValue({ title: 'Bases de datos' });
    const moduleRef = await Test.createTestingModule({
      providers: [
        CourseQuestionsService,
        { provide: TENANT_PRISMA, useValue: tenantPrisma },
        { provide: CourseAccessService, useValue: courseAccess },
      ],
    }).compile();
    service = moduleRef.get(CourseQuestionsService);
  });

  describe('list', () => {
    beforeEach(() => {
      tenantPrisma.question.findMany.mockResolvedValue([stored]);
    });

    it('el editor ve isCorrect en las opciones', async () => {
      courseAccess.resolveReadable.mockResolvedValue({ version: { id: 'v-2' }, isEditor: true });

      await expect(service.list(courseId, userId, UserRole.instructor)).resolves.toEqual([
        { ...stored, courseId },
      ]);
      expect(tenantPrisma.question.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { courseVersionId: 'v-2' }, orderBy: { position: 'asc' } }),
      );
    });

    it('el colaborador no ve isCorrect', async () => {
      courseAccess.resolveReadable.mockResolvedValue({ version: { id: 'v-1' }, isEditor: false });

      const [question] = await service.list(courseId, userId, UserRole.collaborator);

      expect(question.options).toEqual([
        { id: 'o-1', content: 'WHERE' },
        { id: 'o-2', content: 'HAVING' },
      ]);
      question.options.forEach((option) => expect(option).not.toHaveProperty('isCorrect'));
    });
  });

  describe('create', () => {
    beforeEach(() => {
      tx.question.aggregate.mockResolvedValue({ _max: { position: 2 } });
      tx.question.create.mockResolvedValue({ ...stored, position: 3 });
    });

    it('crea la pregunta después de la última, con opciones en orden 1..n', async () => {
      await expect(service.create(workspaceId, userId, courseId, dto)).resolves.toEqual({
        ...stored,
        position: 3,
        courseId,
      });
      expect(tx.question.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            courseVersionId: draft.id,
            prompt: dto.prompt,
            position: 3,
            options: {
              create: [
                { content: 'WHERE', isCorrect: false, position: 1 },
                { content: 'HAVING', isCorrect: true, position: 2 },
                { content: 'ORDER BY', isCorrect: false, position: 3 },
              ],
            },
          },
        }),
      );
    });

    it('usa la posición 1 si el borrador no tiene preguntas', async () => {
      tx.question.aggregate.mockResolvedValue({ _max: { position: null } });

      await service.create(workspaceId, userId, courseId, dto);

      expect(tx.question.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ position: 1 }) }),
      );
    });

    it('registra el evento con el título del curso', async () => {
      await service.create(workspaceId, userId, courseId, dto);

      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: {
          workspaceId,
          authorUserId: userId,
          entityType: 'course',
          entityId: courseId,
          description: 'Pregunta agregada al curso "Bases de datos"',
        },
      });
    });

    it('responde 409 si otra creación tomó la misma posición', async () => {
      tx.question.create.mockRejectedValue(prismaError('P2002'));

      await expect(service.create(workspaceId, userId, courseId, dto)).rejects.toThrow(
        new ConflictException('Otro cambio ocurrió al mismo tiempo, reintenta'),
      );
    });

    it('propaga el 409 si el curso no tiene borrador', async () => {
      const error = new ConflictException('El curso ya está publicado y no se puede editar');
      courseAccess.findDraft.mockRejectedValue(error);

      await expect(service.create(workspaceId, userId, courseId, dto)).rejects.toBe(error);
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('borra las opciones antes que la pregunta y registra el evento', async () => {
      tenantPrisma.question.findFirst.mockResolvedValue({ id: questionId });

      await service.remove(workspaceId, userId, courseId, questionId);

      expect(tx.questionOption.deleteMany).toHaveBeenCalledWith({ where: { questionId } });
      expect(tx.question.delete).toHaveBeenCalledWith({ where: { id: questionId } });
      expect(tx.questionOption.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
        tx.question.delete.mock.invocationCallOrder[0],
      );
      expect(tx.auditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          description: 'Pregunta eliminada del curso "Bases de datos"',
        }),
      });
    });

    it('responde 404 sin borrar nada si la pregunta no es del borrador', async () => {
      tenantPrisma.question.findFirst.mockResolvedValue(null);

      await expect(service.remove(workspaceId, userId, courseId, questionId)).rejects.toThrow(
        new NotFoundException(`No existe una pregunta con id ${questionId} en este curso`),
      );
      expect(tenantPrisma.question.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: questionId, courseVersionId: draft.id } }),
      );
      expect(tenantPrisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
