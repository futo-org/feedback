import { Constants } from './constants.js';
import { Platform, type Category } from './enum.js';

type TitleSource = { category: Category; project: string; platform: Platform | null };

export const toDefaultTitle = ({ category, project, platform }: TitleSource) => {
  const name = Constants.Submit.DefaultTitle[category];
  const source = platform === null || platform === Platform.Other ? project : `${project}-${platform}`;

  return `${name} from ${source}`;
};
