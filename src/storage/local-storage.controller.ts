import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  PayloadTooLargeException,
  Put,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../auth/public.decorator';
import { LocalStorageService, UploadTooLargeError } from './local-storage.service';
import { StorageService, assertValidKey, attachmentDisposition } from './storage.service';

const DEFAULT_FILE_NAME = 'archivo';
export const MAX_LOCAL_UPLOAD_BYTES = 512 * 1024 * 1024;

@ApiExcludeController()
@Public()
@Controller('local-storage')
export class LocalStorageController {
  constructor(private readonly storage: StorageService) {}

  @Get(':key')
  async download(@Param('key') key: string, @Query('name') name?: string): Promise<StreamableFile> {
    const storage = this.localStorage();

    try {
      const stream = await storage.read(key);
      return new StreamableFile(stream, {
        type: 'application/octet-stream',
        disposition: attachmentDisposition(name || DEFAULT_FILE_NAME),
      });
    } catch {
      throw new NotFoundException('Archivo no encontrado');
    }
  }

  @Put(':key')
  @HttpCode(HttpStatus.NO_CONTENT)
  async upload(@Param('key') key: string, @Req() request: Request): Promise<void> {
    const storage = this.localStorage();
    try {
      assertValidKey(key);
    } catch {
      throw new NotFoundException();
    }

    try {
      await storage.write(key, request, MAX_LOCAL_UPLOAD_BYTES);
    } catch (error) {
      if (error instanceof UploadTooLargeError) {
        throw new PayloadTooLargeException(error.message);
      }
      throw error;
    }
  }

  private localStorage(): LocalStorageService {
    if (!(this.storage instanceof LocalStorageService)) {
      throw new NotFoundException();
    }
    return this.storage;
  }
}
