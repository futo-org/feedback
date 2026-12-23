export const isNestedDeeper = (json: unknown, maxLevels: number) => {
  let containers = [json].filter((value) => isContainer(value));
  for (let level = 0; level < maxLevels && containers.length > 0; level++) {
    containers = containers.flatMap((container) => Object.values(container).filter((value) => isContainer(value)));
  }

  return containers.length > 0;
};

export const hasInfiniteNumber = (json: unknown): boolean =>
  isContainer(json)
    ? Object.values(json).some((value) => hasInfiniteNumber(value))
    : typeof json === 'number' && !Number.isFinite(json);

export const isContainer = (value: unknown): value is object => typeof value === 'object' && value !== null;
