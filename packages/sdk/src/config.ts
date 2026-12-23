export type KindResponseDto = { id: string; name: string };

export type ProjectResponseDto = {
  id: string;
  name: string;
  policyUrl: string;
  repository: string | null;
  kinds: KindResponseDto[];
};

export type ConfigResponseDto = { projects: ProjectResponseDto[]; turnstileSiteKey: string };
