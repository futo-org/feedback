import { hasFieldErrors } from '#lib/admin/errors.js';
import { modalManager, toastManager } from '@immich/ui';
import {
  createQuery,
  MutationCache,
  MutationObserver,
  mutationOptions,
  QueryClient,
  type CreateMutationOptions,
  type DefaultError,
  type DefinedCreateQueryResult,
  type MutateOptions,
  type NonUndefinedGuard,
  type QueryKey,
  type UndefinedInitialDataOptions,
} from '@tanstack/svelte-query';

declare module '@tanstack/svelte-query' {
  interface Register {
    mutationMeta: {
      success?: { toast?: string };
      error?: { toast?: string };
    };
  }
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: Infinity,
    },
  },
  mutationCache: new MutationCache({
    onSuccess: (_data, _variables, _onMutateResult, { meta }) => {
      const toast = meta?.success?.toast;
      if (toast) {
        toastManager.primary(toast);
      }
    },
    onError: (error, _variables, _onMutateResult, { meta }) => {
      const toast = meta?.error?.toast;
      if (toast && !hasFieldErrors(error)) {
        toastManager.danger({ title: toast, description: error.message });
      }
    },
  }),
});

export const asMutation = <TArgs extends unknown[], TData, TError = DefaultError>(
  fn: (...args: TArgs) => Promise<TData>,
  options?: Omit<CreateMutationOptions<TData, TError, TArgs>, 'mutationFn'>,
) => mutationOptions({ ...options, mutationFn: (args: TArgs) => fn(...args) });

type ExecuteMutationOptions<TData, TError, TVariables> = MutateOptions<TData, TError, TVariables> & {
  confirm?: Parameters<typeof modalManager.showDialog>[0];
};

export const executeMutation = async <TData, TError, TVariables>(
  options: () => CreateMutationOptions<TData, TError, TVariables>,
  variables: TVariables,
  { confirm, ...mutateOptions }: ExecuteMutationOptions<TData, TError, TVariables> = {},
): Promise<TData | undefined> => {
  if (confirm && !(await modalManager.showDialog(confirm))) {
    return;
  }

  const observer = new MutationObserver(queryClient, options());
  const unsubscribe = observer.subscribe(() => {});
  try {
    return await observer.mutate(variables, mutateOptions);
  } catch {
    return;
  } finally {
    unsubscribe();
  }
};

const getPreloadedData = <TQueryFnData>(queryKey: QueryKey) => {
  const data = queryClient.getQueryData<TQueryFnData, QueryKey, NonUndefinedGuard<TQueryFnData>>(queryKey);
  if (data === undefined) {
    throw new Error(`${JSON.stringify(queryKey)} must be loaded first`);
  }

  return data;
};

export const createPreloadedQuery = <TQueryFnData, TError, TData, TQueryKey extends QueryKey>(
  optionsFn: () => UndefinedInitialDataOptions<TQueryFnData, TError, TData, TQueryKey>,
): DefinedCreateQueryResult<TData, TError> =>
  createQuery(
    () => {
      const options = optionsFn();

      return { ...options, initialData: getPreloadedData<TQueryFnData>(options.queryKey) };
    },
    () => queryClient,
  );
