import { Result, Schema } from 'effect';
import {
  AuthenticationSessionSchema,
  AuthenticationUnavailableError,
  type AuthenticationOperation,
  type AuthenticationSession,
} from '@omoikane/application/authentication';

const decodeAuthenticationSession = Schema.decodeUnknownResult(
  AuthenticationSessionSchema
);

const ProviderSessionSchema = Schema.Struct({
  user: Schema.Struct({
    id: Schema.Unknown,
    email: Schema.Unknown,
  }),
});

/**
 * Converts a Supabase session into the application-owned session projection.
 *
 * Tokens and provider metadata are discarded. Email is required by the
 * current email/password application contract; a provider session without an
 * email is treated as an unavailable authentication result.
 */
export const mapAuthenticationSession = (
  session: unknown,
  operation: AuthenticationOperation
): Result.Result<AuthenticationSession, AuthenticationUnavailableError> => {
  const providerSession = Schema.decodeUnknownResult(ProviderSessionSchema)(
    session
  );

  if (Result.isFailure(providerSession)) {
    return Result.fail(
      new AuthenticationUnavailableError({
        operation,
        cause: providerSession.failure,
      })
    );
  }

  const email = providerSession.success.user.email;

  if (typeof email !== 'string' || email.trim().length === 0) {
    return Result.fail(
      new AuthenticationUnavailableError({
        operation,
        cause: new Error('The authenticated user has no usable email address.'),
      })
    );
  }

  return decodeAuthenticationSession({
    userId: providerSession.success.user.id,
    email: email.trim(),
  }).pipe(
    Result.mapError(
      (cause) =>
        new AuthenticationUnavailableError({
          operation,
          cause,
        })
    )
  );
};
