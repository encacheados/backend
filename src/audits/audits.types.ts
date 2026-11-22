import { AssignmentStatus } from '../generated/prisma/client';

export interface SnapshotAssignment {
  status: AssignmentStatus;
  completedAt: Date | null;
}

export interface MemberAssignment extends SnapshotAssignment {
  userId: string;
}

export interface TargetCounts {
  assigned: number;
  completedOnTime: number;
  completedLate: number;
  overdueIncomplete: number;
  inProgress: number;
}

export interface SnapshotTeam {
  id: string;
  name: string;
  dueAt: Date | null;
  memberIds: string[];
}

export interface TeamSnapshot {
  team: SnapshotTeam;
  counts: TargetCounts;
}

export interface AuditSnapshot {
  capturedAt: Date;
  uniqueMemberCount: number;
  teams: TeamSnapshot[];
}

export interface PublishedCourse {
  id: string;
  title: string;
  versionId: string;
}

export interface Auditor {
  id: string;
  name: string;
}

export interface AuditSelection {
  workspaceId: string;
  authorId: string;
  auditor: Auditor;
  course: PublishedCourse;
  teams: SnapshotTeam[];
}
