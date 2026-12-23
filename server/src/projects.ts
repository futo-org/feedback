import type { KindDefinition, KindDefinitions } from '@futo-org/feedback-sdk';
import { z } from 'zod';
import { Constants } from './constants.js';

const uniqueIds = (message: string) => (items: { id: string }[], ctx: z.RefinementCtx) => {
  const seen = new Set<string>();
  for (const [index, { id }] of items.entries()) {
    if (seen.has(id)) {
      ctx.addIssue({ code: 'custom', message, path: [index, 'id'] });
    }
    seen.add(id);
  }
};

const entryShape = {
  id: z.string().regex(Constants.Project.IdPattern),
  name: z.string().trim().min(1),
};

const kindSchema = z.strictObject(entryShape);

const projectSchema = z.strictObject({
  ...entryShape,
  policyUrl: z.url({ protocol: /^https$/ }),
  repository: z.string().regex(Constants.Project.RepositoryPattern).nullable().default(null),
  kinds: z.array(kindSchema).superRefine(uniqueIds('Duplicate kind id')).default([]),
});

const registrySchema = z.strictObject({
  $schema: z.string().optional(),
  projects: z.array(projectSchema).min(1).superRefine(uniqueIds('Duplicate project id')),
});

type RegistryProject = z.infer<typeof registrySchema>['projects'][number];

type Kind = RegistryProject['kinds'][number] & { definition: KindDefinition };

export type Project = Omit<RegistryProject, 'kinds'> & { kinds: Kind[] };

export const loadProjects = (input: unknown, definitions: KindDefinitions): Project[] => {
  const { projects } = registrySchema.parse(input);
  const unlisted = new Map(
    Object.entries(definitions).flatMap(([projectId, kinds]) =>
      Object.entries(kinds).map(([kindId, definition]) => [kindKey(projectId, kindId), definition] as const),
    ),
  );
  const issues: z.core.$ZodIssue[] = [];

  const linked = projects.map((project, projectIndex) => ({
    ...project,
    kinds: project.kinds.flatMap((kind, kindIndex) => {
      const key = kindKey(project.id, kind.id);
      const definition = unlisted.get(key);
      unlisted.delete(key);
      if (!definition) {
        issues.push(registryIssue(`Kind ${key} is not in code`, ['projects', projectIndex, 'kinds', kindIndex, 'id']));
        return [];
      }

      return { ...kind, definition };
    }),
  }));

  for (const key of unlisted.keys()) {
    issues.push(registryIssue(`Kind ${key} is not listed`, ['projects']));
  }

  if (issues.length > 0) {
    throw new z.ZodError(issues);
  }

  return linked;
};

const kindKey = (projectId: string, kindId: string) => `${projectId}/${kindId}`;

const registryIssue = (message: string, path: PropertyKey[]): z.core.$ZodIssue => ({
  code: 'custom',
  message,
  path,
  input: undefined,
});
