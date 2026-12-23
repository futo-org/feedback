import { describe, expect, it } from 'vitest';
import { toBase64Url } from './base64.js';
import { Constants } from './constants.js';
import { Category, HandoffError, Platform } from './enum.js';
import { decodeHandoff, encodeHandoff, type HandoffPayloadDto } from './handoff.js';

const deflate = async (bytes: Uint8Array<ArrayBuffer>) => {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

const encodeText = async (text: string) => toBase64Url(await deflate(new TextEncoder().encode(text)));

const fragmentOf = async (value: unknown) => `${Constants.Handoff.Param}=${await encodeText(JSON.stringify(value))}`;

const newPayload = (): HandoffPayloadDto => ({
  version: 1,
  project: 'immich',
  kind: 'datetime',
  category: Category.Bug,
  title: 'Wrong date for été 東京 📷.jpg',
  description: 'The date is off by one day.',
  appVersion: '2.4.0',
  platform: Platform.Web,
  data: { fileName: 'été 東京 📷.jpg', tags: { GPSLatitude: 40.7 } },
});

const nest = (levels: number) => {
  let value: unknown[] = [];
  for (let level = 1; level < levels; level++) {
    value = [value];
  }

  return value;
};

describe(encodeHandoff.name, () => {
  it('produces a base64url input parameter without padding', async () => {
    const fragment = await encodeHandoff(newPayload());

    expect(fragment).toMatch(/^input=[\w-]+$/);
  });

  it('round trips non-ascii text', async () => {
    const payload = newPayload();

    const result = await decodeHandoff(await encodeHandoff(payload));

    expect(result).toEqual({ success: true, payload });
  });

  it('accepts a leading hash', async () => {
    const result = await decodeHandoff(`#${await encodeHandoff(newPayload())}`);

    expect(result).toEqual({ success: true, payload: newPayload() });
  });

  it('fills absent optional fields with null', async () => {
    const result = await decodeHandoff(await encodeHandoff({ version: 1, project: 'immich' }));

    expect(result).toEqual({
      success: true,
      payload: {
        version: 1,
        project: 'immich',
        kind: null,
        category: null,
        title: null,
        description: null,
        appVersion: null,
        platform: null,
        data: null,
      },
    });
  });

  it('round trips data near the size limit', async () => {
    const payload = { ...newPayload(), data: { text: 'é東📷'.repeat(29_000) } };

    const result = await decodeHandoff(await encodeHandoff(payload));

    expect(new TextEncoder().encode(JSON.stringify(payload.data)).byteLength).toBeGreaterThan(260_000);
    expect(result).toEqual({ success: true, payload });
  });

  it('refuses data over the size limit', async () => {
    const payload = { ...newPayload(), data: { text: 'é東📷'.repeat(30_000) } };

    expect(await decodeHandoff(await encodeHandoff(payload))).toEqual({
      success: false,
      error: HandoffError.WrongShape,
    });
  });
});

describe(decodeHandoff.name, () => {
  it.each([
    { title: 'missing input', fragment: 'other=abc' },
    { title: 'characters outside base64url', fragment: 'input=abc+def/' },
    { title: 'padding', fragment: 'input=YWJj=' },
  ])('refuses $title', async ({ fragment }) => {
    expect(await decodeHandoff(fragment)).toEqual({ success: false, error: HandoffError.NotBase64Url });
  });

  it('refuses bytes that are not deflate data', async () => {
    const fragment = `input=${toBase64Url(new Uint8Array([255, 255, 255, 255]))}`;

    expect(await decodeHandoff(fragment)).toEqual({ success: false, error: HandoffError.Damaged });
  });

  it('stops a compression bomb at 1 MiB', async () => {
    const bomb = await deflate(new Uint8Array(64 * 1024 * 1024));
    const fragment = `input=${toBase64Url(bomb)}`;

    expect(fragment.length).toBeLessThan(100_000);
    expect(await decodeHandoff(fragment)).toEqual({ success: false, error: HandoffError.TooLarge });
  });

  it('accepts data nested as deep as a submit allows', async () => {
    const payload = { ...newPayload(), data: nest(Constants.Json.MaxNesting - 1) };

    expect(await decodeHandoff(await fragmentOf(payload))).toEqual({ success: true, payload });
  });

  it('refuses data nested deeper than a submit allows', async () => {
    const fragment = await fragmentOf({ ...newPayload(), data: nest(Constants.Json.MaxNesting) });

    expect(await decodeHandoff(fragment)).toEqual({ success: false, error: HandoffError.WrongShape });
  });

  it('refuses data nested 100,000 levels deep', async () => {
    const levels = 100_000;
    const text = `{"version":1,"project":"immich","kind":"datetime","data":${'['.repeat(levels)}${']'.repeat(levels)}}`;

    const result = await decodeHandoff(`input=${await encodeText(text)}`);

    expect(result.success).toBe(false);
  });

  it('refuses decoded text that is not json', async () => {
    const fragment = `input=${await encodeText('{not json')}`;

    expect(await decodeHandoff(fragment)).toEqual({ success: false, error: HandoffError.NotJson });
  });

  it.each([
    { title: 'a version other than 1', value: { ...newPayload(), version: 2 } },
    { title: 'a version that is not a number', value: { ...newPayload(), version: '1' } },
  ])('refuses $title', async ({ value }) => {
    expect(await decodeHandoff(await fragmentOf(value))).toEqual({
      success: false,
      error: HandoffError.UnknownVersion,
    });
  });

  it.each([
    { title: 'an array', value: [1, 2] },
    { title: 'no version', value: { project: 'immich' } },
    { title: 'no project', value: { version: 1 } },
    { title: 'an unknown key', value: { ...newPayload(), traceId: 'abc' } },
    { title: 'an unknown category', value: { ...newPayload(), category: 'praise' } },
    { title: 'a title over the limit', value: { ...newPayload(), title: 'x'.repeat(201) } },
    { title: 'a description over the limit', value: { ...newPayload(), description: 'x'.repeat(10_001) } },
    { title: 'an app version over the limit', value: { ...newPayload(), appVersion: 'x'.repeat(65) } },
    { title: 'data without a kind', value: { ...newPayload(), kind: null } },
  ])('refuses $title as the wrong shape', async ({ value }) => {
    expect(await decodeHandoff(await fragmentOf(value))).toEqual({ success: false, error: HandoffError.WrongShape });
  });
});
