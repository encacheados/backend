import { VersionStatus } from '../../generated/prisma/client';
import { effectiveStatus, effectiveStatusFilter } from './course-status';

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

});

describe('effectiveStatusFilter', () => {
  it('filtra los publicados solo por tener una versión publicada', () => {
    expect(effectiveStatusFilter(VersionStatus.published)).toEqual({
      versions: { some: { status: 'published' }, none: { status: { in: [] } } },
    });
  });

  it('excluye de los borradores a los cursos con versión publicada', () => {
    expect(effectiveStatusFilter(VersionStatus.draft)).toEqual({
      versions: { some: { status: 'draft' }, none: { status: { in: ['published'] } } },
    });
  });

  it('excluye de los retirados a los cursos con versión publicada o en borrador', () => {
    expect(effectiveStatusFilter(VersionStatus.retired)).toEqual({
      versions: { some: { status: 'retired' }, none: { status: { in: ['published', 'draft'] } } },
    });
  });
});
