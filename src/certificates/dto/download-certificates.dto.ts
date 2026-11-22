import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsUUID } from 'class-validator';
import { MAX_CERTIFICATES_PER_ZIP } from '../certificate-zip';

export class DownloadCertificatesDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: MAX_CERTIFICATES_PER_ZIP,
    uniqueItems: true,
    description: `Entre 1 y ${MAX_CERTIFICATES_PER_ZIP} ids de certificados propios, sin repetir`,
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_CERTIFICATES_PER_ZIP)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  certificateIds!: string[];
}
