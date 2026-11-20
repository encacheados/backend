import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { attachmentDisposition } from '../storage/storage.service';
import { CertificateList } from './certificate.response';
import { CERTIFICATES_ZIP_NAME, buildZipStream } from './certificate-zip';
import { DOWNLOAD_CERTIFICATE_ERRORS, DOWNLOAD_CERTIFICATES_ERRORS } from './certificates-api-errors';
import { DownloadCertificatesDto } from './dto/download-certificates.dto';
import { CertificatesService } from './certificates.service';

@ApiTags('certificates')
@ApiWorkspace()
@Controller('me/certificates')
export class CertificatesController {
  constructor(private readonly certificatesService: CertificatesService) {}

  @ApiWorkspaceErrors({ 400: ['skip o take no son válidos'] })
  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ): Promise<CertificateList> {
    return this.certificatesService.listForUser(user.id, query);
  }

  @ApiWorkspaceErrors(DOWNLOAD_CERTIFICATE_ERRORS)
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'El certificado en PDF', schema: { type: 'string', format: 'binary' } })
  @Get(':certificateId/download')
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('certificateId', ParseUUIDPipe) certificateId: string,
  ): Promise<StreamableFile> {
    const { fileName, content } = await this.certificatesService.downloadForUser(user.id, certificateId);
    return new StreamableFile(content, {
      type: 'application/pdf',
      disposition: attachmentDisposition(fileName),
    });
  }

  @ApiWorkspaceErrors(DOWNLOAD_CERTIFICATES_ERRORS)
  @ApiProduces('application/zip')
  @ApiOkResponse({
    description: 'Un ZIP con un PDF por certificado; los nombres repetidos se numeran',
    schema: { type: 'string', format: 'binary' },
  })
  @Post('download')
  @HttpCode(HttpStatus.OK)
  async downloadMany(
    @CurrentUser() user: AuthenticatedUser,
    @Body() { certificateIds }: DownloadCertificatesDto,
  ): Promise<StreamableFile> {
    const files = await this.certificatesService.downloadManyForUser(user.id, certificateIds);
    return new StreamableFile(buildZipStream(files), {
      type: 'application/zip',
      disposition: attachmentDisposition(CERTIFICATES_ZIP_NAME),
    });
  }
}
