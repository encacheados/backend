import { ApiProperty } from '@nestjs/swagger';

export class SummaryResponse {
  @ApiProperty({ type: 'integer' })
  activeCourses!: number;

  @ApiProperty({ type: 'integer' })
  draftCourses!: number;

  @ApiProperty({ type: 'integer' })
  enrolledPeople!: number;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      'Porcentaje de asignaciones con plazo efectivo vencido completadas a tiempo; null si no hay ninguna',
  })
  compliancePercentage!: number | null;
}

export class DeadlineEvent {
  @ApiProperty({ description: 'Identificador opaco del evento' })
  id!: string;

  courseId!: string;
  courseName!: string;
  teamId!: string;
  teamName!: string;
  dueAt!: Date;

  @ApiProperty({ type: 'integer' })
  assignmentCount!: number;
}

export class DeadlineList {
  events!: DeadlineEvent[];
}
