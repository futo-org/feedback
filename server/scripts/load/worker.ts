import { Constants } from './constants.ts';

const { Origin, SiteverifyHost } = Constants.Stub;
const send = fetch;

globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.host === SiteverifyHost) {
    return send(new URL(url.pathname, Origin), init);
  }

  if (url.origin !== Origin) {
    throw new Error(`Refusing to call ${url.origin} from a load test`);
  }

  return send(input, init);
};

export { default } from '../../src/index.js';
