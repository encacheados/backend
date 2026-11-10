import { ApiProperty } from '@nestjs/swagger';
import { IsRut } from '../../common/rut/is-rut.decorator';

export class AddInstructorDto {
  @ApiProperty({
    example: '18567890-K',
    description: 'RUT en formato canónico, sin puntos y con K mayúscula',
  })
  @IsRut()
  instructorRut!: string;
}
