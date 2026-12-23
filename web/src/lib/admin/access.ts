import { Constants } from '#lib/constants.js';
import { AccessKind } from '#lib/enums.js';
import {
  FeedbackHttpError,
  FeedbackNetworkError,
  UserRole,
  type AuthStatusResponseDto,
  type AuthUserResponseDto,
} from '@futo-org/feedback-sdk';

type AdminAccess =
  | { kind: AccessKind.Allowed; user: AuthUserResponseDto }
  | { kind: AccessKind.SignIn; href: string }
  | { kind: AccessKind.Forbidden }
  | { kind: AccessKind.Failed; status: number };

const getSignInHref = ({ pathname, search }: Pick<URL, 'pathname' | 'search'>) =>
  `${Constants.Admin.SignInPath}?returnTo=${encodeURIComponent(pathname.replace(/^\/+/, '/') + search)}`;

export const checkAdminAccess = async (
  getStatus: () => Promise<AuthStatusResponseDto>,
  url: URL,
): Promise<AdminAccess> => {
  try {
    const { user, role } = await getStatus();
    return role === UserRole.Admin ? { kind: AccessKind.Allowed, user } : { kind: AccessKind.Forbidden };
  } catch (error) {
    return toFailedAccess(error, url);
  }
};

const toFailedAccess = (error: unknown, url: URL): AdminAccess => {
  if (error instanceof FeedbackNetworkError) {
    return { kind: AccessKind.Failed, status: Constants.Http.ServiceUnavailable };
  }

  if (!(error instanceof FeedbackHttpError)) {
    throw error;
  }

  switch (error.status) {
    case Constants.Http.Unauthorized: {
      return { kind: AccessKind.SignIn, href: getSignInHref(url) };
    }
    case Constants.Http.Forbidden: {
      return { kind: AccessKind.Forbidden };
    }
    default: {
      return { kind: AccessKind.Failed, status: error.status };
    }
  }
};
