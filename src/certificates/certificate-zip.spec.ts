import { Readable } from 'stream';
import { buildZipStream } from './certificate-zip';

describe('buildZipStream', () => {
  async function readAll(stream: Readable): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks);
  }

  function countEntries(zip: Buffer): number {
    return zip.toString('latin1').split('PK\x03\x04').length - 1;
  }

  it('arma un ZIP con un archivo por certificado', async () => {
    const zip = await readAll(
      buildZipStream([
        { fileName: 'induccion.pdf', content: Buffer.from('%PDF-1') },
        { fileName: 'induccion-2.pdf', content: Buffer.from('%PDF-2') },
      ]),
    );

    expect(zip.subarray(0, 2).toString()).toBe('PK');
    expect(countEntries(zip)).toBe(2);
    expect(zip.toString('latin1')).toContain('induccion-2.pdf');
  });
});
