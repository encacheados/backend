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
