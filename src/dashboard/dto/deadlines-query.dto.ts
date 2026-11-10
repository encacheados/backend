import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601, Matches } from 'class-validator';
import { ISO_TIMEZONE_MESSAGE, ISO_TIMEZONE_SUFFIX } from '../../common/dto/iso-date';

export class DeadlinesQueryDto {
  @ApiProperty({
    format: 'date-time',
    description: 'Inicio del rango, incluido. ISO 8601 con zona horaria',
    example: '2026-12-01T00:00:00-03:00',
  })
  @IsISO8601({ strict: true })
  @Matches(ISO_TIMEZONE_SUFFIX, { message: ISO_TIMEZONE_MESSAGE })
  from!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Fin del rango, excluido. ISO 8601 con zona horaria',
    example: '2027-01-01T00:00:00-03:00',
  })
  @IsISO8601({ strict: true })
  @Matches(ISO_TIMEZONE_SUFFIX, { message: ISO_TIMEZONE_MESSAGE })
  to!: string;
}
