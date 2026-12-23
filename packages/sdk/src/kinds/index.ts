import type { KindDefinition } from './definition.js';
import { immichDateTime } from './immich-datetime.js';
import { immichDiagnostics } from './immich-diagnostics.js';
import { immichGeocoding } from './immich-geocoding.js';

export type * from './correction.js';
export * from './definition.js';
export * from './immich-datetime.js';

export type KindDefinitions = Record<string, Record<string, KindDefinition>>;

export const kindDefinitions: KindDefinitions = {
  immich: { datetime: immichDateTime, geocoding: immichGeocoding, diagnostics: immichDiagnostics },
};

export const findKind = (project: string, kind: string) => {
  const definitions = Object.hasOwn(kindDefinitions, project) ? kindDefinitions[project] : {};
  return Object.hasOwn(definitions, kind) ? definitions[kind] : null;
};

export const requiresDescription = (project: unknown, kind: unknown) => {
  if (typeof project !== 'string' || typeof kind !== 'string') {
    return kind === null;
  }

  return findKind(project, kind)?.describe === null;
};
