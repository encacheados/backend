import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { LocalStorageService, UploadTooLargeError } from './local-storage.service';

async function readAll(stream: Readable): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

describe('LocalStorageService', () => {
  const key = 'workspaces/ws/resources/res';
  let rootDir: string;
  let service: LocalStorageService;

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), 'trace-storage-'));
    service = new LocalStorageService(rootDir, 'http://api.test');
  });

  afterEach(async () => {
    jest.useRealTimers();
    await rm(rootDir, { recursive: true, force: true });
  });

  it('save crea las carpetas y read devuelve el mismo contenido', async () => {
    await service.save(key, Buffer.from('hola'));

    await expect(readFile(join(rootDir, key), 'utf8')).resolves.toBe('hola');
    await expect(readAll(await service.read(key))).resolves.toBe('hola');
  });

  it('read falla si el archivo no existe', async () => {
    await expect(service.read(key)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('delete borra el archivo y no falla si ya no existe', async () => {
    await service.save(key, Buffer.from('hola'));

    await service.delete(key);
    await service.delete(key);

    await expect(service.read(key)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('getDownloadUrl apunta al endpoint local con la key y el nombre codificados', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-01T12:00:00Z'));

    const result = await service.getDownloadUrl(key, 'Política.pdf');

    expect(result).toEqual({
      url: 'http://api.test/api/local-storage/workspaces%2Fws%2Fresources%2Fres?name=Pol%C3%ADtica.pdf',
      expiresAt: new Date('2026-11-01T12:10:00Z'),
    });
  });

  it('getDownloadUrl agrega disposition cuando se pide vista previa', async () => {
    const { url } = await service.getDownloadUrl(key, 'Política.pdf', 'inline');

    expect(url).toBe(
      'http://api.test/api/local-storage/workspaces%2Fws%2Fresources%2Fres?name=Pol%C3%ADtica.pdf&disposition=inline',
    );
  });

  it('getUploadUrl apunta al PUT local con el Content-Type y vence en 15 minutos', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-01T12:00:00Z'));

    const result = await service.getUploadUrl(key, 'video/mp4');

    expect(result).toEqual({
      url: 'http://api.test/api/local-storage/workspaces%2Fws%2Fresources%2Fres',
      method: 'PUT',
      headers: { 'Content-Type': 'video/mp4' },
      expiresAt: new Date('2026-11-01T12:15:00Z'),
    });
  });

  it('write guarda el stream y getMetadata devuelve su tamaño y md5', async () => {
    const data = Buffer.from('contenido del video');

    await service.write(key, Readable.from([data.subarray(0, 5), data.subarray(5)]), 100);

    await expect(service.getMetadata(key)).resolves.toEqual({
      size: data.length,
      md5: createHash('md5').update(data).digest(),
    });
  });

  it('write acepta un archivo justo en el límite', async () => {
    await service.write(key, Readable.from([Buffer.alloc(10)]), 10);

    await expect(service.getMetadata(key)).resolves.toMatchObject({ size: 10 });
  });

  it('write sobre el límite falla y no deja el archivo a medias', async () => {
    const source = Readable.from([Buffer.alloc(10), Buffer.alloc(10)]);

    await expect(service.write(key, source, 15)).rejects.toBeInstanceOf(UploadTooLargeError);
    await expect(service.getMetadata(key)).resolves.toBeNull();
  });

  it('getMetadata devuelve null si el archivo no existe', async () => {
    await expect(service.getMetadata(key)).resolves.toBeNull();
  });

  it('getMetadata propaga los errores que no son de archivo inexistente', async () => {
    await service.save(key, Buffer.from('hola'));

    await expect(service.getMetadata('workspaces/ws')).rejects.toMatchObject({ code: 'EISDIR' });
  });

  it('usa uploads y localhost:8080 por defecto', async () => {
    const result = await new LocalStorageService().getDownloadUrl(key, 'a');

    expect(result.url.startsWith('http://localhost:8080/api/local-storage/')).toBe(true);
  });

  it.each(['../fuera', 'a/../../fuera', 'a.txt'])('rechaza la key %p', async (badKey) => {
    await expect(service.save(badKey, Buffer.from('x'))).rejects.toThrow();
    await expect(service.read(badKey)).rejects.toThrow();
    await expect(service.delete(badKey)).rejects.toThrow();
    await expect(service.getDownloadUrl(badKey, 'x')).rejects.toThrow();
    await expect(service.getUploadUrl(badKey, 'x')).rejects.toThrow();
    await expect(service.getMetadata(badKey)).rejects.toThrow();
    await expect(service.write(badKey, Readable.from([]), 10)).rejects.toThrow();
  });
});
