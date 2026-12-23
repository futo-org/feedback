import { once } from 'node:events';
import { createServer, type IncomingMessage } from 'node:http';
import { text } from 'node:stream/consumers';
import { Constants } from './constants.ts';

const { SiteverifyPath, GatewayToken } = Constants.Stub;

const newCounts = () => ({
  siteverify: 0,
  requestMetrics: 0,
  traces: 0,
  consumerMetrics: 0,
  gatewayBytes: 0,
  stored: 0,
  retried: 0,
  deadLetters: 0,
  unknown: 0,
});

export const startStub = async (port: number) => {
  const counts = newCounts();

  const countLines = (body: string) => {
    const lines = body.split('\n');
    counts[lines.some((line) => line.startsWith('feedback_http,')) ? 'requestMetrics' : 'consumerMetrics']++;
    for (const line of lines) {
      if (!line.startsWith('feedback_intake,')) {
        continue;
      }

      counts.deadLetters += Number(line.includes(',queue=dead_letter,'));
      counts.retried += Number(line.includes(',outcome=retried,'));
      counts.stored += Number(line.includes(',outcome=stored,'));
    }
  };

  const answer = ({ url = '', headers }: IncomingMessage, body: string) => {
    if (url === SiteverifyPath) {
      counts.siteverify++;
      return { status: 200, body: JSON.stringify({ success: true }) };
    }

    if (headers.authorization !== `Bearer ${GatewayToken}`) {
      counts.unknown++;
      return { status: 401, body: '' };
    }

    counts.gatewayBytes += Buffer.byteLength(body);
    if (url.startsWith('/traces/')) {
      counts.traces++;
    } else {
      countLines(body);
    }
    return { status: 204, body: '' };
  };

  const server = createServer((request, response) => {
    void text(request).then((received) => {
      const { status, body } = answer(request, received);
      response.writeHead(status).end(body);
    });
  });
  server.listen(port, 'localhost');
  await once(server, 'listening');

  return {
    counts,
    stop: () => {
      server.closeAllConnections();
      server.close();
    },
  };
};
