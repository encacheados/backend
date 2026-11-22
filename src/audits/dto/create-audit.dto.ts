import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsUUID } from 'class-validator';

export const MAX_TEAMS_PER_AUDIT = 100;

export class CreateAuditDto {
  @ApiProperty({ format: 'uuid', description: 'Miembro activo del workspace con rol auditor' })
  @IsUUID('4')
  auditorId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  courseId!: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: MAX_TEAMS_PER_AUDIT,
    uniqueItems: true,
    description: 'Equipos con el curso asignado y al menos un colaborador activo, sin repetir',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_TEAMS_PER_AUDIT)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  teamIds!: string[];
}
