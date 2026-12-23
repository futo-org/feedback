import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';
import rootPackage from '../package.json' with { type: 'json' };
import type { BuildInfo } from './src/lib/build-info.js';

const worker = 'http://localhost:8790';
const turnstile = 'https://challenges.cloudflare.com';
const announcerStyle = 'sha256-S8qMpvofolR8Mpjy4kQvEm7m1q8clzU4dfDH0AmvZjo=';

const readCommit = () => {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
};

const buildInfo: BuildInfo = { version: rootPackage.version, commit: readCommit(), builtAt: new Date().toISOString() };

export default defineConfig({
  define: { __BUILD_INFO__: JSON.stringify(buildInfo) },
  plugins: [
    tailwindcss(),
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: adapter({ fallback: 'index.html' }),
      csp: {
        mode: 'hash',
        directives: {
          'default-src': ['self'],
          'script-src': ['self', turnstile],
          'frame-src': [turnstile],
          'style-src-attr': ['unsafe-hashes', announcerStyle],
          'base-uri': ['none'],
          'object-src': ['none'],
        },
      },
    }),
  ],
  server: {
    port: 5180,
    strictPort: true,
    proxy: { '/v1': { target: worker }, '/health': { target: worker } },
  },
  test: {
    expect: { requireAssertions: true },
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,ts}'],
  },
});
