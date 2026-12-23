import { Constants } from './constants.js';

const { HighlightMaxLength, HighlightMaxRun, IndentMaxLength, RunSeparator } = Constants.DataText;

export const toDataText = (data: unknown) => {
  const indented = JSON.stringify(data, null, 2);
  if (isFastToHighlight(indented)) {
    return { text: indented, isHighlighted: true };
  }

  return { text: indented.length > IndentMaxLength ? JSON.stringify(data) : indented, isHighlighted: false };
};

const isFastToHighlight = (text: string) =>
  text.length <= HighlightMaxLength && text.split(RunSeparator).every((run) => run.length <= HighlightMaxRun);
