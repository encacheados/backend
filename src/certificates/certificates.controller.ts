import { Controller, Get, Param, ParseUUIDPipe, Query, StreamableFile } from '@nestjs/common';
import { ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { attachmentDisposition } from '../storage/storage.service';
import { CertificateList } from './certificate.response';
import { DOWNLOAD_CERTIFICATE_ERRORS } from './certificates-api-errors';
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
}
