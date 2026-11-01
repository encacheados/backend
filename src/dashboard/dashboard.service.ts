import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectTenantPrisma, TenantPrismaClient } from '../prisma/tenant-prisma';
import { compliancePercentage } from '../assignments/compliance';
import { AssignmentStatus, Prisma, VersionStatus } from '../generated/prisma/client';
import { DeadlinesQueryDto } from './dto/deadlines-query.dto';

export interface SummaryResponse {
  activeCourses: number;
  draftCourses: number;
  enrolledPeople: number;
  compliancePercentage: number | null;
}

export interface DeadlineEvent {
  id: string;
  courseId: string;
  courseName: string;
  teamId: string;
  teamName: string;
  dueAt: Date;
  assignmentCount: number;
}

export interface DeadlineList {
  events: DeadlineEvent[];
}

@Injectable()
export class DashboardService {
  constructor(@InjectTenantPrisma() private readonly tenantPrisma: TenantPrismaClient) {}

  async getDeadlines({ from, to }: DeadlinesQueryDto): Promise<DeadlineList> {
    const start = new Date(from);
    const end = new Date(to);
    if (start >= end) {
      throw new BadRequestException('from debe ser anterior a to');
    }

    const assignments = await this.tenantPrisma.courseAssignment.findMany({
      where: {
        dueAt: { gte: start, lt: end },
        status: { not: AssignmentStatus.expired },
      },
      select: {
        dueAt: true,
        team: { select: { id: true, name: true } },
        courseVersion: { select: { course: { select: { id: true, title: true } } } },
      },
      orderBy: [
        { dueAt: 'asc' },
        { courseVersion: { course: { title: 'asc' } } },
        { team: { name: 'asc' } },
      ],
    });

    const events = new Map<string, DeadlineEvent>();
    for (const { dueAt, team, courseVersion } of assignments) {
      const { id: courseId, title: courseName } = courseVersion.course;
      const key = `${courseId}:${team.id}:${dueAt!.toISOString()}`;
      const event = events.get(key);
      if (event) {
        event.assignmentCount += 1;
      } else {
        events.set(key, {
          id: Buffer.from(key).toString('base64url'),
          courseId,
          courseName,
          teamId: team.id,
          teamName: team.name,
          dueAt: dueAt!,
          assignmentCount: 1,
        });
      }
    }

    return { events: [...events.values()] };
  }

  async getSummary(): Promise<SummaryResponse> {
    const [activeCourses, draftCourses, enrolledPeople, dueAssignments] =
      await this.tenantPrisma.$transaction(
        [
          this.tenantPrisma.course.count({
            where: { versions: { some: { status: VersionStatus.published } } },
          }),
          this.tenantPrisma.course.count({
            where: { versions: { some: { status: VersionStatus.draft } } },
          }),
          this.tenantPrisma.courseAssignment.findMany({
            distinct: ['userId'],
            select: { userId: true },
          }),
          this.tenantPrisma.courseAssignment.findMany({
            where: { dueAt: { lt: new Date() } },
            select: { status: true, completedAt: true, dueAt: true },
          }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );

    return {
      activeCourses,
      draftCourses,
      enrolledPeople: enrolledPeople.length,
      compliancePercentage: compliancePercentage(dueAssignments),
    };
  }
}
