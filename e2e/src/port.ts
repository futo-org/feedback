import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { Constants } from './constants.js';

const { DefaultPort, PortVariable } = Constants.Worker;

export const resolvePort = async () => (process.env[PortVariable] ??= String(await findPort(DefaultPort)));

const findPort = async (preferred: number): Promise<number> => {
  const server = createServer().listen(preferred);
  try {
    await once(server, 'listening');
  } catch {
    return findPort(0);
  }

  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
};
