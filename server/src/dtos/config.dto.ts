import type { ProjectResponseDto } from '@futo-org/feedback-sdk';
import type { Project } from '../projects.js';

export const mapProject = ({ id, name, policyUrl, repository, kinds }: Project): ProjectResponseDto => ({
  id,
  name,
  policyUrl,
  repository,
  kinds: kinds.map((kind) => ({ id: kind.id, name: kind.name })),
});
