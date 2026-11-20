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

  @ApiProperty({ type: 'integer', description: 'Miembros que ya tenían el curso' })
  skippedAssignmentsCount!: number;
}

export class AssignableTeam {
  teamId!: string;
  name!: string;

  @ApiProperty({ type: 'integer', description: 'Colaboradores activos del equipo sin el curso' })
  pendingMembersCount!: number;

  @ApiProperty({ description: 'El equipo ya tiene el curso asignado' })
  hasCourse!: boolean;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'Plazo que ya tiene el equipo; null si no tiene el curso o no tiene plazo',
  })
  dueAt!: Date | null;
}

export type AssignableTeamsByCourse = Record<string, AssignableTeam[]>;
