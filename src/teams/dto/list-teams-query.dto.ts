import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { toBoolean } from '../../common/dto/boolean';
import { UserStatus } from '../../generated/prisma/client';

export class ListTeamsQueryDto {
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @ApiPropertyOptional({ description: 'true: solo equipos con al menos un curso asignado' })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  hasAssignments?: boolean;
}
