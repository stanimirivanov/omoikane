import { Context, type Effect, type Stream } from 'effect';
import type { AuthenticationError } from './authentication-error';
import type {
  AuthenticationSession,
  AuthenticationSessionChange,
} from './authentication-session';
import type { EmailPasswordCredentials } from './email-password-credentials';

/**
 * Successful account-registration outcomes supported by the provider-neutral
 * application boundary.
 */
export type SignUpResult =
  | {
      readonly status: 'authenticated';
      readonly session: AuthenticationSession;
    }
  | {
      readonly status: 'confirmation-required';
      readonly email: string;
    };

/** Provider-independent confirmation-email request passed to authentication. */
export interface ConfirmationEmailResendRequest {
  readonly email: string;
  readonly redirectUrl: string;
}

/** Provider-independent reset-email request passed to authentication. */
export interface PasswordResetRequest {
  readonly email: string;
  readonly redirectUrl: string;
}

/**
 * Outbound application port for authentication.
 *
 * The port describes authentication capabilities in application terminology.
 * Implementations may use Supabase or another provider, but provider-specific
 * clients, sessions, errors, and event types must not cross this boundary.
 */
export interface AuthenticationService {
  /**
   * Retrieves the browser session's current access token for one trusted API
   * request. Callers must use it transiently and must not persist it in state.
   */
  readonly getCurrentAccessToken: () => Effect.Effect<
    string,
    AuthenticationError
  >;

  /**
   * Builds a program that retrieves the currently persisted session.
   *
   * Success is either the current application session or `null`. Expected
   * provider failures use the application authentication error vocabulary.
   */
  readonly getCurrentSession: () => Effect.Effect<
    AuthenticationSession | null,
    AuthenticationError
  >;

  /**
   * Builds a program that authenticates using email and password.
   */
  readonly signIn: (
    credentials: EmailPasswordCredentials
  ) => Effect.Effect<AuthenticationSession, AuthenticationError>;

  /**
   * Builds a program that registers an email/password account.
   *
   * Providers may either create a session immediately or require email
   * confirmation before authentication is possible.
   */
  readonly signUp: (
    credentials: EmailPasswordCredentials
  ) => Effect.Effect<SignUpResult, AuthenticationError>;

  /** Builds a program that resends an account-confirmation email. */
  readonly resendConfirmationEmail: (
    request: ConfirmationEmailResendRequest
  ) => Effect.Effect<void, AuthenticationError>;

  /** Builds a program that sends a password-recovery email. */
  readonly requestPasswordReset: (
    request: PasswordResetRequest
  ) => Effect.Effect<void, AuthenticationError>;

  /** Builds a program that replaces the current recovery session's password. */
  readonly updatePassword: (
    password: string
  ) => Effect.Effect<void, AuthenticationError>;

  /**
   * Builds a program that ends the current authentication session.
   */
  readonly signOut: () => Effect.Effect<void, AuthenticationError>;

  /**
   * Produces future authentication-session changes.
   *
   * Every stream subscription owns one provider listener. Interrupting the
   * stream must release that listener.
   */
  readonly sessionChanges: Stream.Stream<
    AuthenticationSessionChange,
    AuthenticationError
  >;
}

/**
 * Typed Effect service key used by authentication use cases.
 *
 * A Tag identifies the required capability; it is not an implementation.
 * The outer runtime supplies an implementation through a Layer.
 */
export const AuthenticationServiceTag = Context.Service<AuthenticationService>(
  '@omoikane/application/authentication/AuthenticationService'
);
