import { Prisma, UserRole, UserStatus } from '../generated/prisma/client';

export function buildActiveCollaboratorWhere(): Prisma.TeamUserWhereInput {
  return {
    leftAt: null,
    membership: { status: UserStatus.active, role: UserRole.collaborator },
  };
}

export function buildTeamWithAssignmentsWhere(): Prisma.TeamWhereInput {
  return { courses: { some: {} } };
}
