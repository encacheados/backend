import { Module } from '@nestjs/common';
import { LocalStorageController } from './local-storage.controller';
import { createStorageService } from './storage.factory';
import { StorageService } from './storage.service';

@Module({
  controllers: [LocalStorageController],
  providers: [{ provide: StorageService, useFactory: () => createStorageService(process.env) }],
  exports: [StorageService],
})
export class StorageModule {}
