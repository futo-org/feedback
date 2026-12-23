import type { ConfigResponseDto } from '@futo-org/feedback-sdk';
import { mapProject } from '../dtos/config.dto.js';
import type { Project } from '../projects.js';

type ConfigOptions = { projects: Project[]; turnstileSiteKey: string };

export class ConfigService {
  constructor(private options: ConfigOptions) {}

  get(): ConfigResponseDto {
    const { projects, turnstileSiteKey } = this.options;
    return { projects: projects.map((project) => mapProject(project)), turnstileSiteKey };
  }
}
