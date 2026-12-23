const fromText = (text: string) => new TextEncoder().encode(text);

const join = (...parts: (number[] | Uint8Array)[]) => Uint8Array.from(parts.flatMap((part) => [...part]));

export const fileStub = {
  png: Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
    (char) => char.codePointAt(0) ?? 0,
  ),
  jpeg: join([255, 216, 255, 224, 0, 16], fromText('JFIF'), [0, 1, 1, 0, 255, 217]),
  webp: join(fromText('RIFF'), [26, 0, 0, 0], fromText('WEBPVP8L'), [13, 0, 0, 0, 47]),
  text: fromText('2026-12-19T10:00:00Z INFO upload started\n2026-12-19T10:00:01Z ERROR upload failed: timeout\n'),
  pdf: join(fromText('%PDF-1.7\n%'), [226, 227, 207, 211], fromText('\n1 0 obj\n<< /Type /Catalog >>\nendobj\n')),
  asciiPdf: fromText('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n'),
  svg: fromText('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
  html: fromText('<!DOCTYPE html><html><body><script>alert(1)</script></body></html>'),
  textWithNul: join(fromText('upload started'), [0], fromText('upload failed')),
  invalidUtf8: join(fromText('upload '), [255, 254, 195], fromText(' failed')),
};

export const newFile = (bytes: Uint8Array, name: string, type = '') =>
  new File([bytes as Uint8Array<ArrayBuffer>], name, { type });

export const newSizedFile = (size: number, name = 'large.txt') => newFile(new Uint8Array(size).fill(97), name);

export const newGeocodingData = (overrides: Record<string, unknown> = {}) => ({
  version: 1,
  tool: { name: 'immich', version: '2.4.0', build: 'cities500-2026-11' },
  input: { latitude: 40.7128, longitude: -74.006 },
  actual: { country: 'United States', state: 'New Jersey', city: 'Hoboken' },
  expected: { country: 'United States', state: 'New York', city: 'New York' },
  ...overrides,
});

export const newDiagnosticsData = (overrides: Record<string, unknown> = {}) => ({
  version: 1,
  page: '/(user)/photos/[[assetId=id]]',
  build: '12345678',
  commit: 'c1404a48f3',
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0',
  viewport: { width: 1440, height: 900, pixelRatio: 2 },
  language: 'en',
  theme: 'dark',
  isSecureContext: true,
  isInstalled: false,
  ...overrides,
});
