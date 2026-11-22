import { Prisma, VersionStatus } from '../generated/prisma/client';
import { buildActiveCollaboratorWhere } from '../teams/team-members';

export function buildAuditEligibleTeamCourseWhere(): Prisma.TeamCourseWhereInput {
  return {
    courseVersion: { status: VersionStatus.published },
    team: { members: { some: buildActiveCollaboratorWhere() } },
  };
}
