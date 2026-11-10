import { ApiProperty } from '@nestjs/swagger';
import { UserRole, UserStatus } from '../generated/prisma/client';
import { UserResponse } from '../users/user.response';

export class UserWorkspaceSummary {
  id!: string;
  name!: string;

  @ApiProperty({ enum: UserRole })
  role!: UserRole;

  @ApiProperty({ type: 'integer', description: 'Miembros activos del workspace' })
  members!: number;

  companyName!: string;

  @ApiProperty({ format: 'date', example: '2026-10-26' })
  createdAt!: string;
}

export class WorkspaceContextUser {
  id!: string;
  name!: string;
}

export class WorkspaceContextWorkspace {
  id!: string;
  name!: string;
}

export class WorkspaceContext {
  user!: WorkspaceContextUser;
  workspace!: WorkspaceContextWorkspace;
}

export class WorkspaceMember extends UserResponse {
  @ApiProperty({ enum: UserRole })
  role!: UserRole;

  @ApiProperty({ enum: UserStatus })
  status!: UserStatus;
}

export class WorkspaceMemberList {
  members!: WorkspaceMember[];

  @ApiProperty({ type: 'integer' })
  total!: number;
}
