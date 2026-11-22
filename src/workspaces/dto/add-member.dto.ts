import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { IsRut } from '../../common/rut/is-rut.decorator';
import { normalizeRut } from '../../common/rut/rut';
import { UserRole } from '../../generated/prisma/client';

export const INVITABLE_ROLES = [
  UserRole.collaborator,
  UserRole.instructor,
  UserRole.auditor,
] as const;

export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export class AddMemberDto {
  @ApiProperty({
    example: '18.567.890-K',
    description: 'RUT válido; acepta puntos y se normaliza a 18567890-K',
  })
  @Transform(({ value }) => (typeof value === 'string' ? normalizeRut(value) : value))
  @IsRut()
  rut!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsIn(INVITABLE_ROLES)
  role: InvitableRole = UserRole.collaborator;
}
