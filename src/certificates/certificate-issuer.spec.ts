import { Prisma } from '../generated/prisma/client';
import { issueCertificate } from './certificate-issuer';

describe('issueCertificate', () => {
  const tx = {
    courseAssignment: { findUniqueOrThrow: jest.fn() },
    certificate: { createMany: jest.fn() },
  };
  const client = tx as unknown as Prisma.TransactionClient;

  const assignmentId = BigInt(7);
  const completedAt = new Date('2026-10-25T12:00:00Z');

  function assignment(overrides: Partial<{ completedAt: Date | null }> = {}) {
    return {
      id: assignmentId,
      workspaceId: 'ws-1',
      userId: 'user-1',
      courseVersionId: 'version-1',
      completedAt,
      user: { user: { name: 'Ana Pérez' } },
      courseVersion: { course: { id: 'course-1', title: 'Inducción' } },
      ...overrides,
    };
  }

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('copia el título del curso y el nombre de la persona, con la fecha de completado', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(assignment());

    await issueCertificate(client, assignmentId);

    expect(tx.courseAssignment.findUniqueOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: assignmentId } }),
    );
    expect(tx.certificate.createMany).toHaveBeenCalledWith({
      data: [
        {
          workspaceId: 'ws-1',
          userId: 'user-1',
          assignmentId,
          courseId: 'course-1',
          courseVersionId: 'version-1',
          courseTitle: 'Inducción',
          holderName: 'Ana Pérez',
          issuedAt: completedAt,
        },
      ],
      skipDuplicates: true,
    });
  });

  it('falla si la asignación no tiene fecha de completado', async () => {
    tx.courseAssignment.findUniqueOrThrow.mockResolvedValue(assignment({ completedAt: null }));

    await expect(issueCertificate(client, assignmentId)).rejects.toThrow('no está completada');
    expect(tx.certificate.createMany).not.toHaveBeenCalled();
  });
});
