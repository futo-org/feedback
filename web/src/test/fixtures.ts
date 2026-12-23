import { Verdict, type ImmichDateTimeData, type ProjectResponseDto } from '@futo-org/feedback-sdk';

export const projects: ProjectResponseDto[] = [
  {
    id: 'immich',
    name: 'Immich',
    policyUrl: 'https://immich.app/privacy-policy',
    repository: 'immich-app/immich',
    kinds: [
      { id: 'datetime', name: 'Date and time' },
      { id: 'geocoding', name: 'Reverse geocoding' },
      { id: 'diagnostics', name: 'Diagnostics' },
    ],
  },
  {
    id: 'futo-notes',
    name: 'FUTO Notes',
    policyUrl: 'https://notes.futo.tech/privacy',
    repository: null,
    kinds: [],
  },
];

export const newDateTimeData = (tags: Record<string, string | number> = {}): ImmichDateTimeData => ({
  version: 1,
  fileName: 'IMG_0001.jpg',
  fileType: 'image/jpeg',
  evidence: {
    tags: { DateTimeOriginal: '2024:06:01 14:30:00', ...tags },
    sidecarTags: null,
    file: { createdAt: '2024-06-01T12:30:00Z', modifiedAt: '2024-06-01T12:30:00Z', birthtime: null },
  },
  result: null,
  previous: null,
  verdict: Verdict.NewCorrect,
  expected: null,
});
