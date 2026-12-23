import { Buffer } from 'node:buffer';
import { unescape } from 'node:querystring';
import { Constants } from '../constants.js';
import { HttpError } from '../errors.js';

const { Multipart } = Constants;

export type MultipartPart = { name: string; fileName: string | null; chunks: AsyncIterable<Uint8Array> };

export async function* parseMultipart(
  source: AsyncIterable<Uint8Array>,
  contentType: string,
): AsyncGenerator<MultipartPart, void> {
  const boundary = Buffer.from(parseParameters(contentType).get('boundary') ?? '');
  if (boundary.length === 0 || boundary.length > Multipart.MaxBoundaryBytes) {
    throw HttpError.invalidForm();
  }

  const reader = new DelimitedReader(source);
  const delimiter = Buffer.concat([Multipart.BoundaryPrefix, boundary]);
  await drain(reader.readUntil(delimiter));
  while (!(await reader.startsWith(Multipart.EndMarker))) {
    const part = parsePart(await reader.readText(Multipart.HeadEnd, Multipart.MaxHeadBytes));
    const content = reader.readUntil(delimiter);
    yield { ...part, chunks: content };
    await drain(content);
  }
}

class DelimitedReader {
  private source: AsyncIterator<Uint8Array>;
  private buffer = Buffer.from(Multipart.LineEnd);

  constructor(source: AsyncIterable<Uint8Array>) {
    this.source = source[Symbol.asyncIterator]();
  }

  async startsWith(prefix: Buffer) {
    while (this.buffer.length < prefix.length) {
      await this.fill();
    }

    return this.buffer.indexOf(prefix) === 0;
  }

  async readText(delimiter: Buffer, maxBytes: number) {
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of this.readUntil(delimiter)) {
      size += chunk.length;
      if (size > maxBytes) {
        throw HttpError.invalidForm();
      }

      chunks.push(chunk);
    }

    return Buffer.concat(chunks).toString();
  }

  async *readUntil(delimiter: Buffer): AsyncGenerator<Uint8Array, void> {
    let index = this.buffer.indexOf(delimiter);
    while (index === -1) {
      yield this.take(Math.max(0, this.buffer.length - delimiter.length + 1));
      await this.fill();
      index = this.buffer.indexOf(delimiter);
    }

    yield this.take(index);
    this.take(delimiter.length);
  }

  private take(length: number) {
    const taken = this.buffer.subarray(0, length);
    this.buffer = this.buffer.subarray(length);
    return taken;
  }

  private async fill() {
    const { done, value } = await this.next();
    if (done) {
      throw HttpError.invalidForm();
    }

    this.buffer = Buffer.concat([this.buffer, value]);
  }

  private async next() {
    try {
      return await this.source.next();
    } catch (error) {
      throw error instanceof HttpError ? error : HttpError.invalidForm();
    }
  }
}

const drain = async (chunks: AsyncGenerator<Uint8Array, void>) => {
  let result = await chunks.next();
  while (!result.done) {
    result = await chunks.next();
  }
};

const parsePart = (head: string) => {
  const [padding, ...headers] = head.split(Multipart.LineEnd);
  const disposition = headers.find((header) => Multipart.Disposition.test(header));
  const parameters = parseParameters(disposition ?? '');
  const name = parameters.get('name');
  if (padding.trim() !== '' || name === undefined) {
    throw HttpError.invalidForm();
  }

  const extended = Multipart.ExtendedValue.exec(parameters.get('filename*') ?? '')?.[1];
  const fileName = extended === undefined ? parameters.get('filename') : unescape(extended);
  return { name, fileName: fileName || null };
};

const parseParameters = (header: string) => {
  const parameters = new Map<string, string>();
  for (const [, name, quoted, token] of header.matchAll(Multipart.Parameter)) {
    const value = quoted?.replaceAll(Multipart.QuotedEscape, (escape) => unescape(escape.replace('\\', '')));
    parameters.set(name.toLowerCase(), value ?? token);
  }

  return parameters;
};
