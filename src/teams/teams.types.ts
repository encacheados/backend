import { TeamCourseWindow } from '../assignments/assignment.types';

export interface TeamRef {
  id: string;
  name: string;
}

export interface Collaborator {
  userId: string;
  email: string;
}

export interface MemberRemoval {
  workspaceId: string;
  authorId: string;
  teamId: string;
  userIds: string[];
}

export interface TeamDeparture {
  removal: MemberRemoval;
  team: TeamRef;
  members: Collaborator[];
}

export interface TeamWithDueCourses {
  id: string;
  name: string;
  teamCourses: TeamCourseWindow[];
}
