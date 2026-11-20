import { AssignmentState } from '../assignments/assignment.types';

export interface LearnerAssignment {
  id: bigint;
  courseVersionId: string;
  state: AssignmentState;
}
