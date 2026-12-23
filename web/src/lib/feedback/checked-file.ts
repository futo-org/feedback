import { type AttachmentProblem, checkAttachment } from '@futo-org/feedback-sdk';

export type CheckedFile = { file: File; problem: AttachmentProblem | undefined };

export const checkFiles = (files: File[]): Promise<CheckedFile[]> =>
  Promise.all(files.map(async (file) => ({ file, problem: await findProblem(file) })));

const findProblem = async (file: File) => {
  const check = await checkAttachment(file);
  return 'problem' in check ? check.problem : undefined;
};
