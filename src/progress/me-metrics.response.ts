import { ApiProperty } from '@nestjs/swagger';
import { TRACKING_STATES, TrackingState } from '../assignments/assignment.types';
import { UserStatus } from '../generated/prisma/client';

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

export class MetricsTeam {
  id!: string;
  name!: string;
}

export class MetricsMember {
  id!: string;
  name!: string;

  @ApiProperty({ enum: UserStatus })
  status!: UserStatus;

  @ApiProperty({ type: [MetricsTeam], description: 'Equipos actuales, por nombre' })
  teams!: MetricsTeam[];
}

export class CollaboratorMetricsResponse extends MeMetricsResponse {
  member!: MetricsMember;
}

export class TeamCourseMetrics extends MetricsSummary {
  courseId!: string;
  title!: string;

  @ApiProperty({ type: 'integer', minimum: 0, description: 'Suma entre los integrantes' })
  completedModules!: number;

  @ApiProperty({ type: 'integer', minimum: 0, description: 'Suma entre los integrantes' })
  totalModules!: number;
}

export class TeamMemberMetrics {
  id!: string;
  name!: string;

  @ApiProperty({ enum: UserStatus })
  status!: UserStatus;

  summary!: MetricsSummary;
}

export class TeamMetricsResponse {
  team!: MetricsTeam;
  summary!: MetricsSummary;

  @ApiProperty({ type: [TeamCourseMetrics], description: 'Cursos del equipo, por título' })
  courses!: TeamCourseMetrics[];

  @ApiProperty({ type: [TeamMemberMetrics], description: 'Colaboradores activos, por nombre' })
  members!: TeamMemberMetrics[];
}
