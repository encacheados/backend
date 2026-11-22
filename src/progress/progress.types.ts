import { AssignmentStatus } from '../generated/prisma/client';
import { AssignmentState } from '../assignments/assignment.types';

export interface LearnerAssignment {
  id: bigint;
  courseVersionId: string;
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
