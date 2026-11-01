import { NotFoundException, StreamableFile } from '@nestjs/common';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { LocalStorageController } from './local-storage.controller';
import { LocalStorageService } from './local-storage.service';
import { StorageService } from './storage.service';

async function readAll(stream: Readable): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

describe('LocalStorageController', () => {
  const key = 'workspaces/ws/resources/res';
  let rootDir: string;
  let storage: LocalStorageService;
  let controller: LocalStorageController;

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), 'trace-storage-'));
    storage = new LocalStorageService(rootDir);
    controller = new LocalStorageController(storage);
  });

  afterEach(async () => {
    await rm(rootDir, { recursive: true, force: true });
  });

  it('devuelve el archivo como descarga con el nombre pedido', async () => {
    await storage.save(key, Buffer.from('hola'));

    const file = await controller.download(key, 'Política.pdf');

    expect(file).toBeInstanceOf(StreamableFile);
    expect(file.options).toMatchObject({
      type: 'application/octet-stream',
      disposition: "attachment; filename*=UTF-8''Pol%C3%ADtica.pdf",
    });
    await expect(readAll(file.getStream())).resolves.toBe('hola');
  });

  it('usa un nombre por defecto si no viene name', async () => {
    await storage.save(key, Buffer.from('hola'));

    const file = await controller.download(key);

    expect(file.options.disposition).toBe("attachment; filename*=UTF-8''archivo");
  });

  it('responde 404 si el archivo no existe', async () => {
    await expect(controller.download(key, 'a.pdf')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('responde 404 si la key es inválida', async () => {
    await expect(controller.download('../.env', 'a')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('responde 404 cuando el driver no es local', async () => {
    const gcs = { read: jest.fn() } as unknown as StorageService;

    await expect(new LocalStorageController(gcs).download(key)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
