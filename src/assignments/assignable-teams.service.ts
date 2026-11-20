import { Injectable } from '@nestjs/common';
import { VersionStatus } from '../generated/prisma/client';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { buildActiveCollaboratorWhere } from '../teams/team-members';
import { buildAssignableTeams } from './assignable-teams';
import { buildAssignmentKey } from './assignment-keys';
import { AssignableTeamsByCourse } from './assignment.response';
import { PublishedCourse, TeamCourseDeadline, TeamWithCollaborators } from './assignment.types';

@Injectable()
export class AssignableTeamsService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async listByCourse(): Promise<AssignableTeamsByCourse> {
    const courses = await this.findPublishedCourses();
    const teams = await this.findTeamsWithCollaborators();
    const [teamCourses, assignedKeys] = await Promise.all([
      this.findTeamCourses(courses),
      this.findAssignedKeys(courses, teams),
    ]);
    return buildAssignableTeams({ courses, teams, teamCourses, assignedKeys, now: new Date() });
  }

  private async findPublishedCourses(): Promise<PublishedCourse[]> {
    const published = { status: VersionStatus.published };
    const courses = await this.tenantPrisma.course.findMany({
      where: { versions: { some: published } },
      select: { id: true, versions: { where: published, select: { id: true } } },
      orderBy: { title: 'asc' },
    });
    return courses.map(({ id, versions }) => ({ courseId: id, versionId: versions[0].id }));
  }

  private async findTeamsWithCollaborators(): Promise<TeamWithCollaborators[]> {
    const activeCollaborator = buildActiveCollaboratorWhere();
    const teams = await this.tenantPrisma.team.findMany({
      where: { members: { some: activeCollaborator } },
      select: {
        id: true,
        name: true,
        members: { where: activeCollaborator, select: { userId: true } },
      },
      orderBy: { name: 'asc' },
    });
    return teams.map(({ id, name, members }) => ({
      id,
      name,
      memberIds: members.map(({ userId }) => userId),
    }));
  }

  private findTeamCourses(courses: PublishedCourse[]): Promise<TeamCourseDeadline[]> {
    return this.tenantPrisma.teamCourse.findMany({
      where: { courseVersionId: { in: courses.map(({ versionId }) => versionId) } },
      select: { teamId: true, courseVersionId: true, dueAt: true },
    });
  }

  private async findAssignedKeys(
    courses: PublishedCourse[],
    teams: TeamWithCollaborators[],
  ): Promise<Set<string>> {
    const assignments = await this.tenantPrisma.courseAssignment.findMany({
      where: {
        userId: { in: teams.flatMap(({ memberIds }) => memberIds) },
        courseVersion: { courseId: { in: courses.map(({ courseId }) => courseId) } },
      },
      select: { userId: true, courseVersion: { select: { courseId: true } } },
    });
    return new Set(
      assignments.map(({ userId, courseVersion }) =>
        buildAssignmentKey(userId, courseVersion.courseId),
      ),
    );
  }
}
