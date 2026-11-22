import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { VersionStatus } from '../../generated/prisma/client';

const BOOLEAN_VALUES: Record<string, boolean> = { true: true, false: false };

export class ListCoursesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(VersionStatus)
  status?: VersionStatus;

  @IsOptional()
  @Transform(({ value }) => BOOLEAN_VALUES[value] ?? value)
  @IsBoolean()
  hasInstructor?: boolean;

  @ApiPropertyOptional({
    description: 'true: solo cursos con un equipo asignado a su versión publicada que tenga colaboradores activos',
  })
  @IsOptional()
  @Transform(({ value }) => BOOLEAN_VALUES[value] ?? value)
  @IsBoolean()
  auditEligible?: boolean;
}
