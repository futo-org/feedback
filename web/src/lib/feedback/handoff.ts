import { HandoffStatus } from '#lib/enums.js';
import {
  Category,
  decodeHandoff,
  findKind,
  type CorrectionDraft,
  type HandoffPayload,
  type KindDefinition,
  type Platform,
  type ProjectResponseDto,
} from '@futo-org/feedback-sdk';

export type Attachment = { kind: string; name: string; data: unknown; definition: KindDefinition };

export type LinkedCorrection = { kind: string; data: CorrectionDraft };

type TypedData = { attachment: Attachment | null; correction: LinkedCorrection | null };

export type Prefill = TypedData & {
  project: string;
  category: Category | null;
  title: string | null;
  description: string | null;
  appVersion: string | null;
  platform: Platform | null;
};

export type HandoffRead =
  | { status: HandoffStatus.None }
  | { status: HandoffStatus.Invalid }
  | { status: HandoffStatus.Valid; prefill: Prefill };

const noTypedData: TypedData = { attachment: null, correction: null };

const invalid = { status: HandoffStatus.Invalid } as const;

export const readHandoff = async (hash: string, projects: ProjectResponseDto[]): Promise<HandoffRead> => {
  if (hash === '') {
    return { status: HandoffStatus.None };
  }

  const result = await decodeHandoff(hash);
  if (!result.success) {
    return invalid;
  }

  const { payload } = result;
  const project = projects.find(({ id }) => id === payload.project);
  if (!project) {
    return invalid;
  }

  const typedData = payload.kind === null ? noTypedData : readTypedData(project, payload.kind, payload);
  if (!typedData) {
    return invalid;
  }

  const { category, title, description, appVersion, platform } = payload;
  return {
    status: HandoffStatus.Valid,
    prefill: {
      project: project.id,
      category: category ?? (typedData.correction ? Category.Correction : null),
      title,
      description,
      appVersion,
      platform,
      ...typedData,
    },
  };
};

const readTypedData = (project: ProjectResponseDto, kind: string, { data }: HandoffPayload): TypedData | null => {
  const listed = project.kinds.find(({ id }) => id === kind);
  const definition = findKind(project.id, kind);
  if (!listed || !definition || data === null) {
    return null;
  }

  if (definition.form) {
    const draft = definition.form.draftSchema.safeParse(data);
    return draft.success ? { attachment: null, correction: { kind, data: draft.data } } : null;
  }

  if (!definition.schema.safeParse(data).success) {
    return null;
  }

  return { attachment: { kind, name: listed.name, data, definition }, correction: null };
};
