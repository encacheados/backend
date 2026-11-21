import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsUUID, Matches } from 'class-validator';
import { ISO_TIMEZONE_MESSAGE, ISO_TIMEZONE_SUFFIX } from '../../common/dto/iso-date';

export class CreateAssignmentDto {
  @IsUUID()
  courseId!: string;

  @IsUUID()
  teamId!: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'ISO 8601 con zona horaria, al menos 24 horas en el futuro. Si el equipo ya tiene el curso, se ignora y se usa el plazo del equipo.',
    example: '2026-12-15T23:59:00-03:00',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(ISO_TIMEZONE_SUFFIX, { message: ISO_TIMEZONE_MESSAGE })
  dueAt?: string;
}
