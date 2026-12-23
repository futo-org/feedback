import { SiteverifyStub } from './helpers.js';

const GatewayStub = { Url: 'https://vmauth.test', Token: 'gateway-token' };

const gatewayBindings = { O11Y_GATEWAY_URL: GatewayStub.Url, O11Y_TOKEN: GatewayStub.Token };

export const prodBindings = {
  ENVIRONMENT: 'prod',
  TURNSTILE_SITE_KEY: '0x4AAAAAAA-site-key',
  TURNSTILE_SECRET_KEY: SiteverifyStub.ProdSecret,
};

export const newProdBindings = (overrides: Record<string, unknown> = {}) => ({
  ...gatewayBindings,
  ...prodBindings,
  ...overrides,
});

export const prodIdentity = 'project=feedback,env=prod,cluster=feedback,provider=cloudflare,region=world';

export const eventsUrl = `${GatewayStub.Url}/serverless/insert/influx/write`;

export const gaugesUrl = `${GatewayStub.Url}/insert/0/influx/write`;

export const tracesUrl = `${GatewayStub.Url}/traces/insert/opentelemetry/v1/traces`;

type OtlpAttribute = { key: string; value: { stringValue?: string; intValue?: string } };

export const toAttributes = (attributes: OtlpAttribute[]) =>
  Object.fromEntries(attributes.map(({ key, value }) => [key, value.stringValue ?? Number(value.intValue)]));

export const newGateway = ({ status = 204 }: { status?: number } = {}) => {
  type OtlpSpan = {
    traceId: string;
    spanId: string;
    parentSpanId?: string;
    name: string;
    kind: number;
    startTimeUnixNano: string;
    endTimeUnixNano: string;
    attributes: OtlpAttribute[];
    status: { code: number };
  };
  type OtlpExport = {
    resourceSpans: { resource: { attributes: OtlpAttribute[] }; scopeSpans: { scope: object; spans: OtlpSpan[] }[] }[];
  };
  type GatewayCall = { url: string; body: string };
  const calls: GatewayCall[] = [];
  const handle = async (request: Request) => {
    if (!request.url.startsWith(GatewayStub.Url) || request.method !== 'POST') {
      return undefined;
    }

    if (request.headers.get('authorization') !== `Bearer ${GatewayStub.Token}`) {
      return new Response('Unauthorized', { status: 401 });
    }

    calls.push({ url: request.url, body: await request.text() });
    return new Response(status === 204 ? null : 'unavailable', { status });
  };

  const getLines = (url: string) => calls.filter((call) => call.url === url).flatMap(({ body }) => body.split('\n'));

  const getTraces = () =>
    calls
      .filter((call) => call.url === tracesUrl)
      .flatMap(({ body }) => (JSON.parse(body) as OtlpExport).resourceSpans)
      .map(({ resource, scopeSpans }) => ({
        resource: toAttributes(resource.attributes),
        spans: scopeSpans.flatMap(({ spans }) => spans),
      }));

  return { calls, handle, getLines, getTraces };
};
