import { projectSearchQuerySchema } from '@futo-org/feedback-sdk';
import type { AuthRequest } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';

export const searchProjects = ({ app, query }: AuthRequest) =>
  app.projectService.search(validate(projectSearchQuerySchema, query));
