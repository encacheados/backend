import { IsRut } from '../../common/rut/is-rut.decorator';

export class AddInstructorDto {
  @IsRut()
  instructorRut: string = "";
}
