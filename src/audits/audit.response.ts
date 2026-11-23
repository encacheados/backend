import { ApiProperty } from '@nestjs/swagger';

export class AuditTeam {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'Nombre del equipo al momento de la auditoría' })
  name!: string;
}

export class AuditCourse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'Título del curso al momento de la auditoría' })
  title!: string;
}

export class AuditCourseVersion extends AuditCourse {
  @ApiProperty({ format: 'uuid' })
  courseVersionId!: string;
}

export class AuditSummary {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  capturedAt!: Date;

  @ApiProperty({ type: [AuditCourse], description: 'Cursos auditados, sin repetir' })
  courses!: AuditCourse[];

  @ApiProperty({ type: [AuditTeam], description: 'Equipos auditados, sin repetir' })
  teams!: AuditTeam[];
}

export class AuditList {
  audits!: AuditSummary[];

  @ApiProperty({ type: 'integer' })
  total!: number;
}

export class AuditCounts {
  @ApiProperty({ type: 'integer', description: 'Asignaciones contadas; sin revocadas' })
  assigned!: number;

  @ApiProperty({ type: 'integer', description: 'Completadas dentro del plazo' })
  completedOnTime!: number;

  @ApiProperty({ type: 'integer', description: 'Completadas después del plazo' })
  completedLate!: number;

  @ApiProperty({ type: 'integer', description: 'Sin completar y con el plazo vencido' })
  overdueIncomplete!: number;

  @ApiProperty({ type: 'integer', description: 'Sin completar y dentro de plazo' })
  active!: number;
}

export class AuditAggregate {
  @ApiProperty({
    type: 'integer',
    description: 'Personas distintas en la fotografía; quien está en varios equipos auditados cuenta una vez',
  })
  uniqueMemberCount!: number;

  @ApiProperty({
    description:
      'Suma de los pares equipo-curso: cuenta asignaciones, por lo que alguien en dos equipos con el mismo curso cuenta dos veces',
  })
  summary!: AuditCounts;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: 'Porcentaje de asignaciones completadas a tiempo; null si no hay ninguna',
  })
  compliancePercentage!: number | null;
}

export class AuditTargetDetail {
  team!: AuditTeam;
  course!: AuditCourseVersion;
  dueAt!: Date | null;
  summary!: AuditCounts;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: 'Porcentaje de asignaciones completadas a tiempo; null si no hay ninguna',
  })
  compliancePercentage!: number | null;
}

export class AuditDetail {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  capturedAt!: Date;
  aggregate!: AuditAggregate;

  @ApiProperty({ type: [AuditTargetDetail], description: 'Un registro por par equipo-curso' })
  targets!: AuditTargetDetail[];
}

export class AuditTeamsCourse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  title!: string;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Versión publicada que se usará en la fotografía; null si el curso no tiene una',
  })
  courseVersionId!: string | null;
}

export class AuditTeamOption {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  name!: string;

  @ApiProperty({ type: 'integer', minimum: 1 })
  activeCollaboratorCount!: number;

  dueAt!: Date | null;
}

export class AuditTeamsResponse {
  course!: AuditTeamsCourse;

  @ApiProperty({
    type: [AuditTeamOption],
    description: 'Equipos con la versión publicada asignada y al menos un colaborador activo',
  })
  teams!: AuditTeamOption[];
}

export class AuditAuditor {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  name!: string;
}

export class CreatedAudit {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  capturedAt!: Date;
  auditor!: AuditAuditor;
  course!: AuditCourseVersion;

  @ApiProperty({ type: [AuditTeam] })
  teams!: AuditTeam[];
}
