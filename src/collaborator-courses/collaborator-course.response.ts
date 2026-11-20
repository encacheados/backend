import { ApiProperty } from '@nestjs/swagger';
import { AssignmentStatus } from '../generated/prisma/client';
import { BLOCKED_REASONS, BlockedReason } from './collaborator-courses.types';

export class CourseTeam {
  id!: string;
  name!: string;
}

export class CollaboratorCourse {
  id!: string;
  title!: string;

  @ApiProperty({ enum: AssignmentStatus, description: 'Estado de la asignación del colaborador' })
  status!: AssignmentStatus;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'Plazo más lejano entre los equipos activos que le dan el curso; null sin plazo',
  })
  dueAt!: Date | null;

  @ApiProperty({ type: 'integer', minimum: 0, maximum: 100 })
  progressPercentage!: number;

  @ApiProperty({
    enum: [...BLOCKED_REASONS],
    nullable: true,
    description: 'Solo en el grupo blocked',
  })
  blockedReason!: BlockedReason | null;

  @ApiProperty({ type: [CourseTeam], description: 'Equipos activos que le dan acceso al curso' })
  teams!: CourseTeam[];
}

export class CollaboratorCourseGroups {
  @ApiProperty({ type: [CollaboratorCourse] })
  completed!: CollaboratorCourse[];

  @ApiProperty({ type: [CollaboratorCourse], description: 'Pendientes y en curso' })
  inProgress!: CollaboratorCourse[];

  @ApiProperty({ type: [CollaboratorCourse], description: 'Plazo vencido o intentos agotados' })
  blocked!: CollaboratorCourse[];
}
