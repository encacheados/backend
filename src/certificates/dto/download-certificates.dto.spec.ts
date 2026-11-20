import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DownloadCertificatesDto } from './download-certificates.dto';

describe('DownloadCertificatesDto', () => {
  const uuid = (n: number) => `6f1c2a4e-1b2c-4d5e-8f90-${n.toString().padStart(12, '0')}`;

  async function errorsFor(certificateIds: unknown): Promise<string[]> {
    const dto = plainToInstance(DownloadCertificatesDto, { certificateIds });
    const errors = await validate(dto);
    return errors.flatMap(({ constraints }) => Object.keys(constraints ?? {}));
  }

  it('acepta entre 1 y 50 UUID distintos', async () => {
    await expect(errorsFor([uuid(1)])).resolves.toEqual([]);
    await expect(errorsFor(Array.from({ length: 50 }, (_, i) => uuid(i)))).resolves.toEqual([]);
  });

  it('rechaza una lista vacía', async () => {
    await expect(errorsFor([])).resolves.toContain('arrayNotEmpty');
  });

  it('rechaza más de 50 ids', async () => {
    await expect(errorsFor(Array.from({ length: 51 }, (_, i) => uuid(i)))).resolves.toContain(
      'arrayMaxSize',
    );
  });

  it('rechaza ids repetidos', async () => {
    await expect(errorsFor([uuid(1), uuid(1)])).resolves.toContain('arrayUnique');
  });

  it('rechaza ids que no son UUID', async () => {
    await expect(errorsFor(['../1'])).resolves.toContain('isUuid');
  });

  it('rechaza si no es una lista', async () => {
    await expect(errorsFor('6f1c2a4e')).resolves.toContain('isArray');
  });
});
