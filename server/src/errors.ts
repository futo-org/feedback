import type {
  ErrorResponseDto,
  SignInFailure,
  ValidationErrorDto,
  ValidationErrorResponseDto,
} from '@futo-org/feedback-sdk';
import { Constants } from './constants.js';

const { Status } = Constants.Http;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: ErrorResponseDto | ValidationErrorResponseDto,
  ) {
    super(body.message);
  }

  static tooManyRequests() {
    return new HttpError(Status.TooManyRequests, { message: 'Too many requests' });
  }

  static payloadTooLarge() {
    return new HttpError(Status.PayloadTooLarge, { message: 'Payload too large' });
  }

  static invalidJson() {
    return new HttpError(Status.BadRequest, { message: 'Invalid JSON' });
  }

  static jsonTooDeep() {
    return new HttpError(Status.BadRequest, { message: 'JSON nested too deep' });
  }

  static jsonNumberOutOfRange() {
    return new HttpError(Status.BadRequest, { message: 'JSON number out of range' });
  }

  static invalidForm() {
    return new HttpError(Status.BadRequest, { message: 'Invalid form data' });
  }

  static validationFailed(errors: ValidationErrorDto[]) {
    return new HttpError(Status.BadRequest, {
      message: 'Validation failed',
      errors: errors.slice(0, Constants.Validation.MaxErrors),
    });
  }

  static unknownProject() {
    return new HttpError(Status.BadRequest, { message: 'Unknown project' });
  }

  static unknownKind() {
    return new HttpError(Status.BadRequest, { message: 'Unknown kind' });
  }

  static verificationFailed() {
    return new HttpError(Status.Forbidden, { message: 'Verification failed' });
  }

  static verificationUnavailable() {
    return new HttpError(Status.ServiceUnavailable, { message: 'Verification unavailable' });
  }

  static submitUnavailable() {
    return new HttpError(Status.ServiceUnavailable, { message: 'Submit unavailable' });
  }

  static unauthenticated() {
    return new HttpError(Status.Unauthorized, { message: 'Unauthenticated' });
  }

  static forbidden() {
    return new HttpError(Status.Forbidden, { message: 'Forbidden' });
  }

  static feedbackNotFound() {
    return new HttpError(Status.NotFound, { message: 'Feedback not found' });
  }

  static feedbackChanged() {
    return new HttpError(Status.Conflict, { message: 'Feedback changed at the same time' });
  }

  static attachmentNotFound() {
    return new HttpError(Status.NotFound, { message: 'Attachment not found' });
  }

  static commentNotFound() {
    return new HttpError(Status.NotFound, { message: 'Comment not found' });
  }

  static tooManyComments() {
    return new HttpError(Status.BadRequest, {
      message: `A report can have at most ${Constants.Comment.MaxFromApiKeys} comments from API keys`,
    });
  }

  static apiKeyNotFound() {
    return new HttpError(Status.NotFound, { message: 'API key not found' });
  }
}

export class SignInError extends Error {
  constructor(readonly reason: SignInFailure) {
    super(`Sign in refused: ${reason}`);
  }
}
