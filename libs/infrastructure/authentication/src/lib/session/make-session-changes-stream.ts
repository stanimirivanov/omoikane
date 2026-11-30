import { Cause, Queue, Effect, Result, Stream } from 'effect';
import {
  AuthenticationUnavailableError,
  type AuthenticationError,
  type AuthenticationSessionChange,
} from '@omoikane/application/authentication';
import type { SupabaseAuthenticationClient } from '../supabase-authentication-client';
import { mapAuthenticationSession } from '../mapping/map-authentication-session';

/**
 * Adapts Supabase's callback-based auth listener into a scoped Effect Stream.
 *
 * Starting the stream registers one `onAuthStateChange` listener. Interrupting
 * the stream closes its Scope and invokes `unsubscribe`, preventing listener
 * leaks and duplicate state updates.
 */
export const makeSessionChangesStream = (
  client: SupabaseAuthenticationClient
): Stream.Stream<AuthenticationSessionChange, AuthenticationError> =>
  Stream.callback<AuthenticationSessionChange, AuthenticationError>(
    (queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const {
            data: { subscription },
          } = client.auth.onAuthStateChange((event, session) => {
            if (session === null) {
              if (event === 'PASSWORD_RECOVERY') {
                Queue.failCauseUnsafe(
                  queue,
                  Cause.fail(
                    new AuthenticationUnavailableError({
                      operation: 'observe-session',
                      cause: new Error(
                        'Password recovery event did not include a session.'
                      ),
                    })
                  )
                );
                return;
              }

              Queue.offerUnsafe(queue, { type: 'session', session: null });
              return;
            }

            const mapped = mapAuthenticationSession(session, 'observe-session');

            Result.match(mapped, {
              onFailure: (error) => {
                Queue.failCauseUnsafe(queue, Cause.fail(error));
              },
              onSuccess: (authenticationSession) => {
                Queue.offerUnsafe(
                  queue,
                  event === 'PASSWORD_RECOVERY'
                    ? {
                        type: 'password-recovery',
                        session: authenticationSession,
                      }
                    : {
                        type: 'session',
                        session: authenticationSession,
                      }
                );
              },
            });
          });

          return subscription;
        }),

        (subscription) =>
          Effect.sync(() => {
            subscription.unsubscribe();
          })
      ),

    {
      bufferSize: 16,
      strategy: 'sliding',
    }
  );
