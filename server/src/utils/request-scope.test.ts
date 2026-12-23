import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoggingRepository } from '../repositories/logging.repository.js';
import { recordEvent, RequestScope, runInScope } from './request-scope.js';

const reservedTags = [
  'project',
  'env',
  'cluster',
  'provider',
  'region',
  'vm_account_id',
  'vm_project_id',
  'job',
  'instance',
  'severity',
  'alertname',
  'aggregator',
];

const newEvent = (tags: Record<string, string>) => ({ measurement: 'feedback', field: 'test', tags, value: 1 });

describe('recordEvent', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(reservedTags)('throws on the reserved tag %s when strict', (tag) => {
    const scope = new RequestScope({ isStrict: true, logger: new LoggingRepository() });

    expect(() => runInScope(scope, () => recordEvent(newEvent({ [tag]: 'x' })))).toThrow(
      `feedback_test cannot be tagged ${tag}`,
    );
  });

  it('drops a reserved tag and logs it when not strict', () => {
    const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const scope = new RequestScope({ isStrict: false, logger: new LoggingRepository() });

    runInScope(scope, () => recordEvent(newEvent({ project: 'x', feedback_project: 'immich' })));

    expect(scope.events).toEqual([newEvent({ feedback_project: 'immich' })]);
    expect(logError).toHaveBeenCalledWith('feedback_test cannot be tagged project, dropped it');
  });
});
