import { countAssignments } from '../assignments/assignment-state';
import { MetricsSummary, TeamCourseMetrics, TeamMemberMetrics } from './me-metrics.response';
import { TeamAssignmentRecord, TeamMetricsCourse, TeamMetricsMember } from './progress.types';

export interface TeamMetrics {
  summary: MetricsSummary;
  courses: TeamCourseMetrics[];
  members: TeamMemberMetrics[];
}

export function buildTeamMetrics(
  members: TeamMetricsMember[],
  courses: TeamMetricsCourse[],
  records: TeamAssignmentRecord[],
): TeamMetrics {
  return {
    summary: summarize(records),
    courses: courses.map((course) => buildCourseMetrics(course, records)),
    members: members.map((member) => ({
      ...member,
      summary: summarize(records.filter(({ userId }) => userId === member.id)),
    })),
  };
}

function buildCourseMetrics(
  { courseId, title }: TeamMetricsCourse,
  records: TeamAssignmentRecord[],
): TeamCourseMetrics {
  const courseRecords = records.filter((record) => record.courseId === courseId);
  return {
    courseId,
    title,
    completedModules: sum(courseRecords.map(({ completedModules }) => completedModules)),
    totalModules: sum(courseRecords.map(({ totalModules }) => totalModules)),
    ...summarize(courseRecords),
  };
}

function summarize(records: TeamAssignmentRecord[]): MetricsSummary {
  return countAssignments(records.map(({ state }) => state));
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
