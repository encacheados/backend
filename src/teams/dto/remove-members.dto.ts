import { ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';

export class RemoveMembersDto {
  @IsUUID()
  teamId!: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('all', { each: true })
  membersIds!: string[];
}
