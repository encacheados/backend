import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../auth/authenticated-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { ApiWorkspace, ApiWorkspaceErrors } from '../common/swagger/api-workspace.decorator';
import { CertificateList } from './certificate.response';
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
}
