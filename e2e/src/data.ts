import {
  Category,
  type CloseReason,
  Constants as Sdk,
  FeedbackStatus,
  type ProjectSummaryResponseDto,
  type SubmitRequestDto,
  type SubmitResponseDto,
  Verdict,
} from '@futo-org/feedback-sdk';
import { newGeocodingData as geocodingStub } from '@futo-org/feedback-sdk/test/stubs';
import { expect, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { Constants } from './constants.js';

export const newWord = () => `w${randomUUID().replaceAll('-', '')}`;

export const newClientIp = () => `2001:db8::${randomUUID().slice(9, 18).replace('-', ':')}`;

export const newReport = (word = newWord()) => ({
  title: `Upload stalls ${word}`,
  description: `The upload stops at 99% ${word}`,
});

export const newDateTimeData = () => ({
  version: 1,
  fileName: 'IMG_0001.jpg',
  fileType: 'image/jpeg',
  evidence: {
    tags: { DateTimeOriginal: '2024:06:01 14:30:00', OffsetTimeOriginal: '+09:00' },
    sidecarTags: null,
    file: { createdAt: '2024-06-01T12:30:00Z', modifiedAt: '2024-06-01T12:30:00Z', birthtime: null },
  },
  result: null,
  previous: null,
  verdict: Verdict.NewCorrect,
  expected: null,
});

export const newGeocodingData = () => {
  const data = geocodingStub();
  return { ...data, expected: { ...data.expected, city: newWord() } };
};

export const signInAsAdmin = async (request: APIRequestContext) => {
  const login = await request.get('/v1/auth/login');
  const { Claims, Username } = Constants.Admin;
  await request.post(login.url(), { form: { username: Username, claims: JSON.stringify(Claims) } });
  await expect(await request.get(Sdk.Api.AuthStatusPath)).toBeOK();
};

export class Data {
  constructor(private request: APIRequestContext) {}

  async createReport({ ip, ...report }: Partial<SubmitRequestDto> & { ip?: string; title?: string } = {}) {
    const dto = {
      project: 'immich',
      category: Category.Bug,
      ...newReport(),
      turnstileToken: Constants.Turnstile.Token,
      ...report,
    };
    const response = await this.request.post(Sdk.Api.SubmitPath, {
      data: dto,
      headers: ip === undefined ? {} : { 'CF-Connecting-IP': ip },
    });
    expect(response.status(), await response.text()).toBe(201);

    const { id }: SubmitResponseDto = await response.json();
    await this.#waitForReport(id);
    return { ...dto, id };
  }

  async getOpenCount(projectId: string) {
    const response = await this.request.get(Sdk.Api.ProjectsPath, { params: { id: projectId } });
    const [project]: ProjectSummaryResponseDto[] = await response.json();
    return project?.openCount;
  }

  async closeReport(id: string, closeReason: CloseReason) {
    const path = `${Sdk.Api.FeedbackPath}/${id}`;
    const report = await this.request.get(path);
    const response = await this.request.patch(path, {
      data: { status: FeedbackStatus.Closed, closeReason },
      headers: { Origin: new URL(report.url()).origin },
    });
    expect(response.status(), await response.text()).toBe(200);
  }

  async #waitForReport(id: string) {
    const getStatus = async () => {
      const response = await this.request.get(`${Sdk.Api.FeedbackPath}/${id}`);
      return response.status();
    };
    await expect.poll(getStatus, { timeout: Constants.Timeout.Intake }).toBe(200);
  }
}
