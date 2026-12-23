import { readdirSync, readFileSync } from 'node:fs';

const kibibytesPerMebibyte = 1024;

const readStatus = (pid: string) => {
  try {
    const status = readFileSync(`/proc/${pid}/status`, 'utf8');
    const getField = (name: string) => new RegExp(String.raw`^${name}:\s+(\S+)`, 'm').exec(status)?.[1] ?? '';
    return { pid, parent: getField('PPid'), name: getField('Name'), peakKibibytes: Number(getField('VmHWM')) };
  } catch {
    return null;
  }
};

export const getWorkerdPeaks = () => {
  const processes = readdirSync('/proc')
    .filter((entry) => /^\d+$/.test(entry))
    .flatMap((pid) => readStatus(pid) ?? []);
  const parents = new Map(processes.map(({ pid, parent }) => [pid, parent]));
  const isOwn = (pid: string | undefined): boolean =>
    pid !== undefined && (pid === String(process.pid) || isOwn(parents.get(pid)));
  return processes
    .filter(({ pid, name }) => name === 'workerd' && isOwn(pid))
    .map(({ peakKibibytes }) => Math.round(peakKibibytes / kibibytesPerMebibyte))
    .toSorted((a, b) => b - a);
};
