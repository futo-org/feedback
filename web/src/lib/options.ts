import { Constants } from './constants.js';

export const toOptions = <T extends string>(values: Record<string, T>, labels: Record<T, string>) =>
  Object.values(values).map((value) => ({ value, label: labels[value] }));

export const toNamedOptions = (items: { id: string; name: string }[]) =>
  items.map(({ id, name }) => ({ value: id, label: name }));

export const fromOption = <T extends string>(option: string) =>
  option === Constants.Admin.AnyOption ? null : (option as T);
