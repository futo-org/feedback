import { Constants } from '#lib/constants.js';

type TurnstileOptions = {
  sitekey: string;
  theme: 'light' | 'dark';
  size: 'flexible';
  callback: (token: string) => void;
  'expired-callback': () => void;
  'timeout-callback': () => void;
  'error-callback': () => boolean;
};

export type Turnstile = {
  render: (container: HTMLElement, options: TurnstileOptions) => string | undefined;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  var turnstile: Turnstile | undefined;
}

let loading: Promise<Turnstile> | undefined;

export const loadTurnstile = async () => {
  loading ??= injectScript();
  const current = loading;
  try {
    return await current;
  } catch (error) {
    if (loading === current) {
      loading = undefined;
    }

    throw error;
  }
};

const injectScript = () => {
  const { promise, resolve, reject } = Promise.withResolvers<Turnstile>();
  if (globalThis.turnstile) {
    resolve(globalThis.turnstile);
    return promise;
  }

  const script = document.createElement('script');
  const fail = () => {
    clearTimeout(timeout);
    script.remove();
    reject(new Error('Turnstile unavailable'));
  };
  const timeout = setTimeout(fail, Constants.Turnstile.LoadTimeoutMs);

  script.src = Constants.Turnstile.ScriptUrl;
  script.async = true;
  script.addEventListener('load', () => {
    if (!globalThis.turnstile) {
      fail();
      return;
    }

    clearTimeout(timeout);
    resolve(globalThis.turnstile);
  });
  script.addEventListener('error', fail);
  document.head.append(script);

  return promise;
};
