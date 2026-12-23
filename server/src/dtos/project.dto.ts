import type { ProjectSummaryResponseDto } from '@futo-org/feedback-sdk';
import { Constants } from '../constants.js';
import type { Project } from '../projects.js';

export const mapProjectSummary = ({ id, name }: Project, openCount: number): ProjectSummaryResponseDto => ({
  id,
  name,
  openCount: Math.min(openCount, Constants.Project.MaxOpenCount),
  hasMoreOpen: openCount > Constants.Project.MaxOpenCount,
});
