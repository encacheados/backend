import { IsIn, IsOptional } from 'class-validator';
import { UserRole } from '../../generated/prisma/client';
import { CreateUserDto } from '../../users/dto/create-user.dto';

export const INVITABLE_ROLES = [UserRole.collaborator, UserRole.instructor] as const;

export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export class AddMemberDto extends CreateUserDto {
  @IsOptional()
  @IsIn(INVITABLE_ROLES)
  role: InvitableRole = UserRole.collaborator;
}
