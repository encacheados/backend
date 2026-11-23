import { isPreviewable, previewTypeFor } from './preview-types';

describe('previewTypeFor', () => {
  it.each([
    ['guia.pdf', 'application/pdf'],
    ['foto.png', 'image/png'],
    ['foto.jpg', 'image/jpeg'],
    ['foto.jpeg', 'image/jpeg'],
    ['clase.mp4', 'video/mp4'],
    ['clase.webm', 'video/webm'],
  ])('reconoce %s como %s', (fileName, mimeType) => {
    expect(previewTypeFor(fileName)).toBe(mimeType);
  });

  it('ignora las mayúsculas de la extensión', () => {
    expect(previewTypeFor('GUIA.PDF')).toBe('application/pdf');
  });

  it.each(['informe.docx', 'datos.xlsx', 'clase.pptx', 'pagina.html', 'logo.svg', 'sin-extension'])(
    'no da vista previa a %s',
    (fileName) => {
      expect(previewTypeFor(fileName)).toBeUndefined();
    },
  );
});

describe('isPreviewable', () => {
  it.each(['application/pdf', 'image/png', 'image/jpeg', 'video/mp4', 'video/webm'])(
    'acepta %s',
    (mimeType) => {
      expect(isPreviewable(mimeType)).toBe(true);
    },
  );

  it.each([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/html',
    'image/svg+xml',
  ])('rechaza %s', (mimeType) => {
    expect(isPreviewable(mimeType)).toBe(false);
  });
});
