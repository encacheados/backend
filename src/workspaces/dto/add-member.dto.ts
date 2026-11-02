import { Transform } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { IsRut } from '../../common/rut/is-rut.decorator';
import { normalizeRut } from '../../common/rut/rut';
import { UserRole } from '../../generated/prisma/client';

export const INVITABLE_ROLES = [UserRole.collaborator, UserRole.instructor] as const;

export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export class AddMemberDto {
  @Transform(({ value }) => (typeof value === 'string' ? normalizeRut(value) : value))
  @IsRut()
  rut!: string;

  @IsOptional()
  @IsIn(INVITABLE_ROLES)
  role: InvitableRole = UserRole.collaborator;
}
