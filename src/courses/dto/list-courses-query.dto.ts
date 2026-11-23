import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { toBoolean } from '../../common/dto/boolean';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { VersionStatus } from '../../generated/prisma/client';

export class ListCoursesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(VersionStatus)
  status?: VersionStatus;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  hasInstructor?: boolean;

  @ApiPropertyOptional({
    description: 'true: solo cursos con un equipo asignado a su versión publicada que tenga colaboradores activos',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  auditEligible?: boolean;
}
