import { Controller, Get, NotFoundException, Param, Query, StreamableFile } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { LocalStorageService } from './local-storage.service';
import { StorageService, attachmentDisposition } from './storage.service';

const DEFAULT_FILE_NAME = 'archivo';

@Public()
@Controller('local-storage')
export class LocalStorageController {
  constructor(private readonly storage: StorageService) {}

  @Get(':key')
  async download(@Param('key') key: string, @Query('name') name?: string): Promise<StreamableFile> {
    if (!(this.storage instanceof LocalStorageService)) {
      throw new NotFoundException();
    }

    try {
      const stream = await this.storage.read(key);
      return new StreamableFile(stream, {
        type: 'application/octet-stream',
        disposition: attachmentDisposition(name || DEFAULT_FILE_NAME),
      });
    } catch {
      throw new NotFoundException('Archivo no encontrado');
    }
  }
}
