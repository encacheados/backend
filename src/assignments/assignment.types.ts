import { AssignmentStatus } from '../generated/prisma/client';

export interface AssignmentRequest {
  workspaceId: string;
  authorId: string;
  courseId: string;
  teamId: string;
  requestedDueAt: Date | null;
}

export interface AssignmentTarget extends AssignmentRequest {
  courseTitle: string;
  courseVersionId: string;
  teamName: string;
}

export interface TeamRoster {
  memberIds: string[];
  newIds: string[];
}

export interface TeamCourseDue {
  dueAt: Date | null;
}

export interface AssignmentPlan {
  target: AssignmentTarget;
  roster: TeamRoster;
  teamCourse: TeamCourseDue | null;
}

export interface PublishedCourse {
  courseId: string;
  versionId: string;
}

export interface TeamWithCollaborators {
  id: string;
  name: string;
  memberIds: string[];
}

export interface TeamCourseDeadline {
  teamId: string;
  courseVersionId: string;
  dueAt: Date | null;
}

export interface AssignableTeamsSource {
  courses: PublishedCourse[];
  teams: TeamWithCollaborators[];
  teamCourses: TeamCourseDeadline[];
  assignedKeys: Set<string>;
  now: Date;
}

export interface AssignableTeamsContext extends AssignableTeamsSource {
  deadlines: Map<string, Date | null>;
}

export interface AssignmentOutcome {
  userId: string;
  courseId: string;
  courseVersionId: string;
  status: AssignmentStatus;
  completedAt: Date | null;
}

export interface TeamCourseWindow {
  courseId: string;
  courseVersionId: string;
  dueAt: Date | null;
  memberIds: string[];
}

export const ACCESS_STATES = ['active', 'overdue_read_only', 'revoked'] as const;
export type AccessState = (typeof ACCESS_STATES)[number];
export const TRACKING_STATES = ['completed', 'overdue_incomplete', 'active', 'revoked'] as const;
export type TrackingState = (typeof TRACKING_STATES)[number];

export interface AssignmentFacts {
  status: AssignmentStatus;
  completedAt: Date | null;
  dueAt: Date | null;
  hasEnablingTeam: boolean;
  attemptsUsed: number;
  maxAttempts: number | null;
}

export type CompletionFacts = Pick<AssignmentFacts, 'status' | 'completedAt' | 'dueAt'>;

export interface AssignmentState {
  tracking: TrackingState;
  accessState: AccessState;
  canViewMaterials: boolean;
  canTakeEvaluation: boolean;
  completedOnTime: boolean;
}

export interface AssignmentCounters {
  assigned: number;
  completed: number;
  overdueIncomplete: number;
  active: number;
}
