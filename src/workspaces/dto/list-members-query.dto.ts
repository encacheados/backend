import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { UserRole, UserStatus } from '../../generated/prisma/client';
import { toBoolean } from '../../common/dto/boolean';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class ListMembersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @ApiPropertyOptional({ description: 'true: solo miembros que pertenecen hoy a algún equipo con al menos un curso asignado' })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  hasAssignments?: boolean;
}
