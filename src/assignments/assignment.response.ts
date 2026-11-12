import { ApiProperty } from '@nestjs/swagger';
import { AssignmentStatus } from '../generated/prisma/client';

export class AssignmentsResponse {
  assignmentId!: string;
  courseId!: string;
  courseVersionId!: string;
  title!: string;

  @ApiProperty({ enum: AssignmentStatus })
  status!: AssignmentStatus;

  startedAt!: Date | null;
  dueAt!: Date | null;

  @ApiProperty({ type: 'integer', minimum: 0, maximum: 100 })
  progressPercentage!: number;
}

export class AssignmentCreationResponse {
  courseId!: string;
  teamId!: string;
  dueAt!: Date | null;

  @ApiProperty({ type: 'integer' })
  createdAssignmentsCount!: number;

  @ApiProperty({ type: 'integer', description: 'Miembros que ya tenían la versión publicada' })
  skippedAssignmentsCount!: number;
}
