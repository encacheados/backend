import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CertificateFonts } from './certificates.types';

const FONTS_DIRECTORY = join(__dirname, 'assets', 'fonts');

let cachedFonts: CertificateFonts | undefined;

export function loadCertificateFonts(): CertificateFonts {
  cachedFonts ??= readCertificateFonts();
  return cachedFonts;
}

function readCertificateFonts(): CertificateFonts {
  return {
    title: readFont('bricolage-grotesque-bold.ttf'),
    body: readFont('lato-regular.ttf'),
    bodyBold: readFont('lato-bold.ttf'),
  };
}

function readFont(fileName: string): Buffer {
  return readFileSync(join(FONTS_DIRECTORY, fileName));
}
