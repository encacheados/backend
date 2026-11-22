import { Prisma } from '../generated/prisma/client';

const ISSUABLE_ASSIGNMENT_SELECT = {
  id: true,
  workspaceId: true,
  userId: true,
  courseVersionId: true,
  completedAt: true,
  user: { select: { user: { select: { name: true } } } },
  courseVersion: { select: { course: { select: { id: true, title: true } } } },
} satisfies Prisma.CourseAssignmentSelect;

type IssuableAssignment = Prisma.CourseAssignmentGetPayload<{
  select: typeof ISSUABLE_ASSIGNMENT_SELECT;
}>;

export async function issueCertificate(
  tx: Prisma.TransactionClient,
  assignmentId: bigint,
): Promise<void> {
  const assignment = await findIssuableAssignment(tx, assignmentId);
  await tx.certificate.createMany({
    data: [buildCertificateData(assignment)],
    skipDuplicates: true,
  });
}

function findIssuableAssignment(
  tx: Prisma.TransactionClient,
  assignmentId: bigint,
): Promise<IssuableAssignment> {
  return tx.courseAssignment.findUniqueOrThrow({
    where: { id: assignmentId },
    select: ISSUABLE_ASSIGNMENT_SELECT,
  });
}

function buildCertificateData(assignment: IssuableAssignment): Prisma.CertificateCreateManyInput {
  const { course } = assignment.courseVersion;
  return {
    workspaceId: assignment.workspaceId,
    userId: assignment.userId,
    assignmentId: assignment.id,
    courseId: course.id,
    courseVersionId: assignment.courseVersionId,
    courseTitle: course.title,
    holderName: assignment.user.user.name,
    issuedAt: pickIssuedAt(assignment),
  };
}

function pickIssuedAt({ id, completedAt }: IssuableAssignment): Date {
  if (!completedAt) {
    throw new Error(`La asignación ${id} no está completada`);
  }
  return completedAt;
}
