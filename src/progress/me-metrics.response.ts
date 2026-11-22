import { ApiProperty } from '@nestjs/swagger';
import { TRACKING_STATES, TrackingState } from '../assignments/assignment.types';

const COURSE_STATES = TRACKING_STATES.filter((state) => state !== 'revoked');

export class MetricsSummary {
  @ApiProperty({ type: 'integer', description: 'completed + overdueIncomplete + active; sin revocadas' })
  assigned!: number;

  @ApiProperty({ type: 'integer', description: 'Completados, a tiempo o tarde' })
  completed!: number;

  @ApiProperty({ type: 'integer', description: 'Sin completar y con el plazo vencido' })
  overdueIncomplete!: number;

  @ApiProperty({ type: 'integer', description: 'Sin completar y dentro de plazo' })
  active!: number;
}

export class CourseMetrics {
  courseId!: string;
  courseVersionId!: string;
  assignmentId!: string;
  title!: string;

  @ApiProperty({ enum: COURSE_STATES })
  state!: TrackingState;

  @ApiProperty({ type: 'integer', minimum: 0 })
  completedModules!: number;

  @ApiProperty({ type: 'integer', minimum: 0 })
  totalModules!: number;

  @ApiProperty({ type: 'integer', minimum: 0, maximum: 100 })
  progressPercentage!: number;

  dueAt!: Date | null;
}

export class MeMetricsResponse {
  summary!: MetricsSummary;

  @ApiProperty({ type: [CourseMetrics], description: 'Cursos no revocados, por fecha límite' })
  courses!: CourseMetrics[];
}
