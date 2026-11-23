import {
  Controller,
  Get,
  Header,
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
import { previewTypeFor } from './preview-types';
import {
  StorageService,
  assertValidKey,
  attachmentDisposition,
  contentDisposition,
} from './storage.service';

const DEFAULT_FILE_NAME = 'archivo';
export const MAX_LOCAL_UPLOAD_BYTES = 512 * 1024 * 1024;

@ApiExcludeController()
@Public()
@Controller('local-storage')
export class LocalStorageController {
  constructor(private readonly storage: StorageService) {}

  @Get(':key')
  @Header('X-Content-Type-Options', 'nosniff')
  async download(
    @Param('key') key: string,
    @Query('name') name?: string,
    @Query('disposition') disposition?: string,
  ): Promise<StreamableFile> {
    const storage = this.localStorage();

    try {
      const stream = await storage.read(key);
      return new StreamableFile(
        stream,
        this.buildResponseOptions(name || DEFAULT_FILE_NAME, disposition),
      );
    } catch {
      throw new NotFoundException('Archivo no encontrado');
    }
  }

  private buildResponseOptions(fileName: string, requested?: string): StreamableFile['options'] {
    const previewType = requested === 'inline' ? previewTypeFor(fileName) : undefined;
    if (!previewType) {
      return { type: 'application/octet-stream', disposition: attachmentDisposition(fileName) };
    }
    return { type: previewType, disposition: contentDisposition('inline', fileName) };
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
