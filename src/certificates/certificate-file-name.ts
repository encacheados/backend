const MAX_BASE_NAME_LENGTH = 80;
const FALLBACK_BASE_NAME = 'certificado';

export function toSafeFileName(title: string): string {
  const slug = buildSlug(title);
  return `${slug || FALLBACK_BASE_NAME}.pdf`;
}

function buildSlug(title: string): string {
  const ascii = removeDiacritics(title).toLowerCase();
  const hyphenated = ascii.replace(/[^a-z0-9]+/g, '-');
  return trimHyphens(trimHyphens(hyphenated).slice(0, MAX_BASE_NAME_LENGTH));
}

function removeDiacritics(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

function trimHyphens(text: string): string {
  return text.replace(/^-+|-+$/g, '');
}
