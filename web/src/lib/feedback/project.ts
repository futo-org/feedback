import { Constants } from '#lib/constants.js';
import { type CorrectionForm, findKind, type ProjectResponseDto } from '@futo-org/feedback-sdk';

type FormKind = { id: string; name: string; form: CorrectionForm };

export const findProjectId = (projects: ProjectResponseDto[], params: Pick<URLSearchParams, 'get'>) => {
  const id = params.get(Constants.ProjectParam);

  return projects.some((project) => project.id === id) ? id : null;
};

export const getFormKinds = (projects: ProjectResponseDto[], projectId: string | null): FormKind[] => {
  const project = projects.find(({ id }) => id === projectId);
  if (!project) {
    return [];
  }

  return project.kinds.flatMap(({ id, name }) => {
    const form = findKind(project.id, id)?.form;
    return form ? { id, name, form } : [];
  });
};
