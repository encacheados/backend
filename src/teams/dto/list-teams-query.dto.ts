import { IsEnum, IsOptional } from 'class-validator';
import { UserStatus } from '../../generated/prisma/client';

export class ListTeamsQueryDto {
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}
