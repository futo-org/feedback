import type { ProjectSearchQueryDto, ProjectSummaryResponseDto } from '@futo-org/feedback-sdk';
import { Constants } from '../constants.js';
import { mapProjectSummary } from '../dtos/project.dto.js';
import type { Project } from '../projects.js';
import type { FeedbackRepository } from '../repositories/feedback.repository.js';

type Repositories = { feedbackRepository: FeedbackRepository };

export class ProjectService {
  constructor(
    private projects: Project[],
    private repositories: Repositories,
  ) {}

  async search({ id }: ProjectSearchQueryDto): Promise<ProjectSummaryResponseDto[]> {
    const projects = this.projects.filter((project) => id === undefined || project.id === id);
    const rows = await this.repositories.feedbackRepository.countOpen(
      projects.map((project) => project.id),
      Constants.Project.MaxOpenCount + 1,
    );
    const counts = new Map(rows.map(({ project, count }) => [project, count]));
    return projects.map((project) => mapProjectSummary(project, counts.get(project.id) ?? 0));
  }
}
