import { IsRut } from '../../common/rut/is-rut.decorator';

export class LookupMemberQueryDto {
  @IsRut()
  rut!: string;
}
