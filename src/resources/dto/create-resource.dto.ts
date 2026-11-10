import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsPositive, IsString, MaxLength } from 'class-validator';

export const MAX_DECLARED_FILE_NAME_LENGTH = 255;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateResourceDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_DECLARED_FILE_NAME_LENGTH)
  fileName!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  mimeType!: string;

  @ApiProperty({ type: 'integer' })
  @IsInt()
  @IsPositive()
  sizeBytes!: number;
}
