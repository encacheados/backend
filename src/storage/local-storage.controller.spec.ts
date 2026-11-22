import { NotFoundException, PayloadTooLargeException, StreamableFile } from '@nestjs/common';
import { HEADERS_METADATA } from '@nestjs/common/constants';
import type { Request } from 'express';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { LocalStorageController, MAX_LOCAL_UPLOAD_BYTES } from './local-storage.controller';
import { LocalStorageService, UploadTooLargeError } from './local-storage.service';
import { StorageService } from './storage.service';

function requestWith(body: string): Request {
  return Readable.from([Buffer.from(body)]) as unknown as Request;
}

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

  it('sirve inline con su tipo un archivo con vista previa', async () => {
    await storage.save(key, Buffer.from('hola'));

    const file = await controller.download(key, 'Política.PDF', 'inline');

    expect(file.options).toMatchObject({
      type: 'application/pdf',
      disposition: "inline; filename*=UTF-8''Pol%C3%ADtica.PDF",
    });
  });

  it.each([
    ['pagina.html', 'inline'],
    ['logo.svg', 'inline'],
    ['informe.docx', 'inline'],
    ['guia.pdf', 'otro'],
  ])('descarga %s cuando disposition es %s', async (fileName, disposition) => {
    await storage.save(key, Buffer.from('hola'));

    const file = await controller.download(key, fileName, disposition);

    expect(file.options).toMatchObject({
      type: 'application/octet-stream',
      disposition: `attachment; filename*=UTF-8''${fileName}`,
    });
  });

  it('declara nosniff en la descarga', () => {
    const headers = Reflect.getMetadata(HEADERS_METADATA, LocalStorageController.prototype.download);

    expect(headers).toContainEqual({ name: 'X-Content-Type-Options', value: 'nosniff' });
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

  describe('upload', () => {
    it('guarda el cuerpo de la petición con el límite local', async () => {
      const write = jest.spyOn(storage, 'write');
      const request = requestWith('contenido');

      await controller.upload(key, request);

      expect(write).toHaveBeenCalledWith(key, request, MAX_LOCAL_UPLOAD_BYTES);
      await expect(readAll(await storage.read(key))).resolves.toBe('contenido');
    });

    it('responde 404 si la key es inválida, sin escribir', async () => {
      const write = jest.spyOn(storage, 'write');

      await expect(controller.upload('../.env', requestWith('x'))).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(write).not.toHaveBeenCalled();
    });

    it('responde 404 cuando el driver no es local', async () => {
      const gcs = { write: jest.fn() } as unknown as StorageService;

      await expect(
        new LocalStorageController(gcs).upload(key, requestWith('x')),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('responde 413 si el archivo supera el límite', async () => {
      jest.spyOn(storage, 'write').mockRejectedValue(new UploadTooLargeError(MAX_LOCAL_UPLOAD_BYTES));

      await expect(controller.upload(key, requestWith('x'))).rejects.toBeInstanceOf(
        PayloadTooLargeException,
      );
    });

    it('propaga los demás errores al escribir', async () => {
      const error = new Error('disco lleno');
      jest.spyOn(storage, 'write').mockRejectedValue(error);

      await expect(controller.upload(key, requestWith('x'))).rejects.toBe(error);
    });
  });
});
