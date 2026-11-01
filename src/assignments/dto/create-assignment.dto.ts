import { IsISO8601, IsOptional, IsUUID, Matches } from 'class-validator';
import { ISO_TIMEZONE_MESSAGE, ISO_TIMEZONE_SUFFIX } from '../../common/dto/iso-date';

export class CreateAssignmentDto {
  @IsUUID()
  courseId!: string;

  @IsUUID()
  teamId!: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(ISO_TIMEZONE_SUFFIX, { message: ISO_TIMEZONE_MESSAGE })
  dueAt?: string;
}
