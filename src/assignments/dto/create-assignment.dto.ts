import { IsISO8601, IsOptional, IsUUID, Matches } from 'class-validator';

export class CreateAssignmentDto {
  @IsUUID()
  courseId!: string;

  @IsUUID()
  teamId!: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/(Z|[+-]\d{2}:\d{2})$/, { message: 'dueAt debe indicar su zona horaria' })
  dueAt?: string;
}
