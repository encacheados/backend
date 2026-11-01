import { VersionStatus } from '../generated/prisma/client';
import { effectiveStatus } from './course-status';

describe('effectiveStatus', () => {
  const published = { status: VersionStatus.published };
  const draft = { status: VersionStatus.draft };
  const retired = { status: VersionStatus.retired };

  it('prioriza la versión publicada sobre las demás', () => {
    expect(effectiveStatus([retired, draft, published])).toBe('published');
  });

  it('prioriza el borrador sobre las versiones retiradas', () => {
    expect(effectiveStatus([retired, draft])).toBe('draft');
  });

  it('devuelve retirado si todas las versiones lo están', () => {
    expect(effectiveStatus([retired, retired])).toBe('retired');
  });

  it('considera en borrador un curso sin versiones', () => {
    expect(effectiveStatus([])).toBe('draft');
  });
});
