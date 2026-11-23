import { AssignmentStatus, UserStatus } from '../generated/prisma/client';
import { AssignmentState, TrackingState } from '../assignments/assignment.types';

export interface LearnerAssignment {
  id: bigint;
  courseVersionId: string;
  attemptsLeft: number | null;
  state: AssignmentState;
}

export interface CompletionProgress {
  status: AssignmentStatus;
  completedModules: number;
  totalModules: number;
  questionsCount: number;
  passedAttempts: number;
}

export interface CompletionResult {
  completed: boolean;
  completedModules: number;
  totalModules: number;
}

export interface TeamMetricsMember {
  id: string;
  name: string;
  status: UserStatus;
}

export interface TeamMetricsCourse {
  courseId: string;
  title: string;
}

export interface TeamAssignmentRecord {
  userId: string;
  courseId: string;
  state: TrackingState;
  completedModules: number;
  totalModules: number;
}
