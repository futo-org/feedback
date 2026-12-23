import { describe, expect, it } from 'vitest';
import { checkAttachment, detectAttachmentType } from './attachment.js';
import { fileStub, newFile, newSizedFile } from './test/stubs.js';

const bytes = (...values: number[]) => Uint8Array.from(values);

const text = (value: string) => new TextEncoder().encode(value);

describe(detectAttachmentType.name, () => {
  it.each([
    { title: 'a PNG', input: fileStub.png, expected: 'image/png' },
    { title: 'a JPEG', input: fileStub.jpeg, expected: 'image/jpeg' },
    { title: 'a WebP', input: fileStub.webp, expected: 'image/webp' },
    { title: 'a log', input: fileStub.text, expected: 'text/plain' },
    { title: 'text with a byte order mark', input: bytes(239, 187, 191, 104, 105), expected: 'text/plain' },
    { title: 'text in other scripts', input: text('Fehler beim Hochladen 上传失败 🙃'), expected: 'text/plain' },
    { title: 'a syslog line', input: text('<34>Oct 11 22:14:15 host app: upload failed'), expected: 'text/plain' },
  ])('detects $title', ({ input, expected }) => {
    expect(detectAttachmentType(input)).toBe(expected);
  });

  it.each([
    { title: 'a PNG signature cut short', input: fileStub.png.slice(0, 7) },
    { title: 'a JPEG signature cut short', input: bytes(255, 216) },
    { title: 'a RIFF file that is not WebP', input: text('RIFF\0\0\0\0WAVEfmt ') },
    { title: 'a PDF', input: fileStub.pdf },
    { title: 'a PDF without binary bytes', input: fileStub.asciiPdf },
    { title: 'an SVG', input: fileStub.svg },
    { title: 'an SVG behind an XML declaration', input: text('<?xml version="1.0"?>\n<svg></svg>') },
    { title: 'HTML', input: fileStub.html },
    {
      title: 'HTML after whitespace and a byte order mark',
      input: Uint8Array.from([239, 187, 191, ...text('\n  <html><body></body></html>')]),
    },
    { title: 'lowercase HTML', input: text('<!doctype html><p>hi</p>') },
    { title: 'text with a NUL byte', input: fileStub.textWithNul },
    { title: 'invalid UTF-8', input: fileStub.invalidUtf8 },
    { title: 'nothing', input: bytes() },
  ])('refuses $title', ({ input }) => {
    expect(detectAttachmentType(input)).toBeUndefined();
  });
});

describe(checkAttachment.name, () => {
  it('returns the detected type and the bytes', async () => {
    expect(await checkAttachment(newFile(fileStub.png, 'notes.txt', 'text/plain'))).toEqual({
      type: 'image/png',
      bytes: fileStub.png,
    });
  });

  it('accepts a file of exactly 5 MiB', async () => {
    expect(await checkAttachment(newSizedFile(5 * 1024 * 1024))).toEqual(
      expect.objectContaining({ type: 'text/plain' }),
    );
  });

  it.each([
    { title: 'an empty file', input: newFile(new Uint8Array(), 'empty.txt'), expected: 'Empty' },
    { title: 'a file over 5 MiB', input: newSizedFile(5 * 1024 * 1024 + 1), expected: 'TooLarge' },
    { title: 'a PDF', input: newFile(fileStub.pdf, 'report.pdf'), expected: 'NotAllowed' },
  ])('refuses $title', async ({ input, expected }) => {
    expect(await checkAttachment(input)).toEqual({ problem: expected });
  });
});
