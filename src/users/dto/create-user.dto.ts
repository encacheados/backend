import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { IsRut } from '../../common/rut/is-rut.decorator';
import { normalizeRut } from '../../common/rut/rut';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateUserDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  name!: string;

  // La BD exige el email en minúsculas (users_email_lowercase_chk).
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  email!: string;

  @ApiProperty({
    example: '18.567.890-K',
    description: 'RUT válido; acepta puntos y se normaliza a 18567890-K',
  })
  @Transform(({ value }) => (typeof value === 'string' ? normalizeRut(value) : value))
  @IsRut()
  rut!: string;

  // bcrypt solo considera los primeros 72 bytes.
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;
}
