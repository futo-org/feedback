import { describe, expect, it } from 'vitest';
import { HttpError } from '../errors.js';
import { parseMultipart } from './multipart.js';

const contentType = 'multipart/form-data; boundary=abc';

const toLines = (...lines: string[]) => lines.join('\r\n');

const newPart = (content: string, parameters = 'name="attachment"; filename="app.log"') =>
  toLines('--abc', `Content-Disposition: form-data; ${parameters}`, 'Content-Type: text/plain', '', content, '');

async function* split(text: string, chunkBytes: number) {
  const bytes = Buffer.from(text);
  for (let index = 0; index < bytes.length; index += chunkBytes) {
    yield bytes.subarray(index, index + chunkBytes);
  }
}

const parse = async (text: string, { type = contentType, chunkBytes = 7 } = {}) => {
  const parts: { name: string; fileName: string | null; content: string }[] = [];
  for await (const { chunks, ...part } of parseMultipart(split(text, chunkBytes), type)) {
    const content: Uint8Array[] = [];
    for await (const chunk of chunks) {
      content.push(Uint8Array.from(chunk));
    }
    parts.push({ ...part, content: Buffer.concat(content).toString() });
  }

  return parts;
};

describe(parseMultipart.name, () => {
  it.each([1, 2, 3, 5, 8, 13, 64, 4096])('reads every part in chunks of %i bytes', async (chunkBytes) => {
    const text = `${newPart('{"a":1}', 'name="body"')}${newPart('first é\r\n')}${newPart('')}--abc--\r\n`;

    expect(await parse(text, { chunkBytes })).toEqual([
      { name: 'body', fileName: null, content: '{"a":1}' },
      { name: 'attachment', fileName: 'app.log', content: 'first é\r\n' },
      { name: 'attachment', fileName: 'app.log', content: '' },
    ]);
  });

  it.each([
    ['part of the delimiter', 'one\r\n--ab\r\n--a\r\n--\r\ntwo'],
    ['the boundary inside a line', 'one --abc two--abc--'],
    ['the boundary after a bare line feed', 'one\n--abc\ntwo'],
    ['the boundary after a bare carriage return', 'one\r--abc--'],
    ['line breaks at both ends', '\r\n\r\none\r\r\n\r\n'],
  ])('keeps a file with %s unchanged', async (_, content) => {
    for (const chunkBytes of [1, 4, 4096]) {
      const parts = await parse(`${newPart(content)}--abc--`, { chunkBytes });

      expect(parts).toEqual([{ name: 'attachment', fileName: 'app.log', content }]);
    }
  });

  it.each([
    ['escaped quotes', String.raw`filename="a \"b\".log"`, 'a "b".log'],
    ['quotes and line breaks as a browser sends them', 'filename="a %22b%22%0D%0A.log"', 'a "b"\r\n.log'],
    ['a percent sign', 'filename="100%.log"', '100%.log'],
    ['a semicolon and a parameter', 'filename="a; name=x; filename=y.log"', 'a; name=x; filename=y.log'],
    ['a trailing backslash', 'filename="logs\\"', 'logs\\'],
    ['raw UTF-8', 'filename="журнал 🙃.log"', 'журнал 🙃.log'],
    ['no quotes', 'filename=app.log', 'app.log'],
    ['an extended value', 'filename="_.log"; filename*=UTF-8\'\'%C3%BC%20.log', 'ü .log'],
    ['a damaged extended value', "filename*=UTF-8''100%.log", '100%.log'],
    ['nothing in it', 'filename=""', null],
  ])('reads a file name with %s', async (_, parameter, fileName) => {
    const parts = await parse(`${newPart('x', `name="attachment"; ${parameter}`)}--abc--`);

    expect(parts).toEqual([{ name: 'attachment', fileName, content: 'x' }]);
  });

  it.each([
    ['a preamble and an epilogue', `hello\r\n${newPart('x')}--abc--\r\nbye`, contentType],
    ['spaces after the boundary', newPart('x').replace('--abc', '--abc \t') + '--abc--', contentType],
    ['a quoted boundary', `${newPart('x')}--abc--`, 'Multipart/Form-Data; charset=utf-8; Boundary="abc"'],
    ['lowercase headers', `${newPart('x').replace('Content-D', 'content-d')}--abc--`, contentType],
  ])('accepts %s', async (_, text, type) => {
    expect(await parse(text, { type })).toEqual([{ name: 'attachment', fileName: 'app.log', content: 'x' }]);
  });

  it('skips the rest of a part nobody read', async () => {
    const names: string[] = [];
    for await (const { name } of parseMultipart(
      split(`${newPart('x')}${newPart('y', 'name="b"')}--abc--`, 5),
      contentType,
    )) {
      names.push(name);
    }

    expect(names).toEqual(['attachment', 'b']);
  });

  it.each([
    ['an empty body', '', contentType],
    ['no final boundary', newPart('x'), contentType],
    ['a cut final boundary', `${newPart('x')}--abc-`, contentType],
    ['a body cut inside the headers', '--abc\r\nContent-Dispo', contentType],
    ['a part with no name', `${newPart('x', 'filename="app.log"')}--abc--`, contentType],
    ['a part with no headers', '--abc\r\n\r\nx\r\n--abc--', contentType],
    ['a longer boundary', `${newPart('x').replace('--abc', '--abcd')}--abc--`, contentType],
    ['bare line feeds', `${newPart('x').replaceAll('\r\n', '\n')}--abc--`, contentType],
    ['headers over 16 KiB', `${newPart('x', `name="${'n'.repeat(16 * 1024)}"`)}--abc--`, contentType],
    ['no boundary parameter', `${newPart('x')}--abc--`, 'multipart/form-data'],
    ['an empty boundary', `${newPart('x')}--abc--`, 'multipart/form-data; boundary=""'],
    ['a boundary over 70 characters', `${newPart('x')}--abc--`, `multipart/form-data; boundary=${'a'.repeat(71)}`],
  ])('rejects %s', async (_, text, type) => {
    await expect(parse(text, { type })).rejects.toEqual(HttpError.invalidForm());
  });

  it('rejects a body that breaks off', async () => {
    async function* source() {
      yield* split(newPart('x'), 4096);
      throw new Error('Network connection lost.');
    }

    const parts = parseMultipart(source(), contentType);
    await parts.next();

    await expect(parts.next()).rejects.toEqual(HttpError.invalidForm());
  });
});
