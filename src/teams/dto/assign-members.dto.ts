import { IsArray, IsOptional, IsUUID } from 'class-validator';

export class AssignMembersDto {
  @IsUUID()
  teamId!: string;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  membersIds: string[] = [];
}
