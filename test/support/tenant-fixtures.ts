import { randomUUID } from 'node:crypto';
import { computeVerifierDigit } from '../../src/common/rut/rut';
import { UserRole } from '../../src/generated/prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';

export interface TenantFixtures {
  workspaceA: string;
  workspaceB: string;
  teamA: string;
  teamB: string;
  adminA: string;
  collaboratorA: string;
  instructorA: string;
  instructorARut: string;
  instructorA2: string;
  adminB: string;
}

function randomRut(): string {
  const body = String(10_000_000 + Math.floor(Math.random() * 89_999_999));
  return `${body}-${computeVerifierDigit(body)}`;
}

export function randomUserData() {
  const suffix = randomUUID().slice(0, 8);
  return { name: `Test ${suffix}`, email: `test-${suffix}@trace.test`, rut: randomRut() };
}

async function createUser(prisma: PrismaService, workspaceId: string, role: UserRole) {
  const user = await prisma.user.create({
    data: {
      ...randomUserData(),
      passHash: 'no-se-usa',
      memberships: { create: { workspaceId, role } },
    },
  });
  return { id: user.id, rut: user.rut };
}

// Dos workspaces de la misma organización, con un equipo y usuarios en cada uno.
export async function createTenantFixtures(prisma: PrismaService): Promise<TenantFixtures> {
  const suffix = randomUUID().slice(0, 8);
  const organization = await prisma.organization.create({ data: { name: `Org ${suffix}` } });
  const [workspaceA, workspaceB] = await Promise.all(
    ['A', 'B'].map(async (name) => {
      const workspace = await prisma.workspace.create({
        data: { name: `${name} ${suffix}`, organizationId: organization.id },
      });
      return workspace.id;
    }),
  );

  const [teamA, teamB] = await Promise.all(
    [workspaceA, workspaceB].map(async (workspaceId) => {
      const team = await prisma.team.create({ data: { name: 'Equipo', workspaceId } });
      return team.id;
    }),
  );

  const instructorA = await createUser(prisma, workspaceA, UserRole.instructor);
  return {
    workspaceA,
    workspaceB,
    teamA,
    teamB,
    adminA: (await createUser(prisma, workspaceA, UserRole.admin)).id,
    collaboratorA: (await createUser(prisma, workspaceA, UserRole.collaborator)).id,
    instructorA: instructorA.id,
    instructorARut: instructorA.rut,
    instructorA2: (await createUser(prisma, workspaceA, UserRole.instructor)).id,
    adminB: (await createUser(prisma, workspaceB, UserRole.admin)).id,
  };
}

export async function deleteTenantFixtures(
  prisma: PrismaService,
  { workspaceA, workspaceB }: TenantFixtures,
): Promise<void> {
  const inWorkspaces = { workspaceId: { in: [workspaceA, workspaceB] } };
  const memberships = await prisma.userWorkspace.findMany({
    where: inWorkspaces,
    select: { userId: true },
  });
  const workspaces = await prisma.workspace.findMany({
    where: { id: { in: [workspaceA, workspaceB] } },
    select: { organizationId: true },
  });

  const inCourses = { courseVersion: { course: inWorkspaces } };
  const inAssignments = { assignment: inWorkspaces };

  await prisma.complianceAuditTarget.deleteMany({ where: inWorkspaces });
  await prisma.complianceAudit.deleteMany({ where: inWorkspaces });
  await prisma.auditEvent.deleteMany({ where: inWorkspaces });
  await prisma.certificate.deleteMany({ where: inWorkspaces });
  await prisma.evaluationAttempt.deleteMany({ where: inAssignments });
  await prisma.moduleProgress.deleteMany({ where: inAssignments });
  await prisma.courseAssignment.deleteMany({ where: inWorkspaces });
  await prisma.teamCourse.deleteMany({ where: inWorkspaces });
  await prisma.questionOption.deleteMany({ where: { question: inCourses } });
  await prisma.question.deleteMany({ where: inCourses });
  await prisma.resource.deleteMany({ where: { module: inCourses } });
  await prisma.module.deleteMany({ where: inCourses });
  await prisma.courseVersion.deleteMany({ where: { course: inWorkspaces } });
  await prisma.course.deleteMany({ where: inWorkspaces });
  await prisma.teamUser.deleteMany({ where: inWorkspaces });
  await prisma.team.deleteMany({ where: inWorkspaces });
  await prisma.userWorkspace.deleteMany({ where: inWorkspaces });
  await prisma.workspace.deleteMany({ where: { id: { in: [workspaceA, workspaceB] } } });
  await prisma.organization.deleteMany({
    where: { id: { in: workspaces.map((workspace) => workspace.organizationId) } },
  });
  await prisma.user.deleteMany({
    where: { id: { in: memberships.map((membership) => membership.userId) } },
  });
}
