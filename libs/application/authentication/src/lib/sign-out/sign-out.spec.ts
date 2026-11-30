import { Effect, Result } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import { AuthenticationUnavailableError } from '../authentication-error';
import type { AuthenticationService } from '../authentication-service';
import { makeAuthenticationServiceLayer } from '../testing';
import { signOut } from './sign-out';

describe('signOut', () => {
  it('delegates to the authentication service', async () => {
    const signOutService: AuthenticationService['signOut'] = vi.fn(() =>
      Effect.succeed(undefined)
    );

    const layer = makeAuthenticationServiceLayer({
      signOut: signOutService,
    });

    await Effect.runPromise(signOut.pipe(Effect.provide(layer)));

    expect(signOutService).toHaveBeenCalledOnce();
  });

  it('propagates the service failure unchanged', async () => {
    const failure = new AuthenticationUnavailableError({
      operation: 'sign-out',
      cause: new Error('Provider unavailable'),
    });

    const signOutService: AuthenticationService['signOut'] = vi.fn(() =>
      Effect.fail(failure)
    );

    const layer = makeAuthenticationServiceLayer({
      signOut: signOutService,
    });

    const result = await Effect.runPromise(
      signOut.pipe(Effect.provide(layer), Effect.result)
    );

    Result.match(result, {
      onFailure: (error) => {
        expect(error).toBe(failure);
      },
      onSuccess: () => {
        throw new Error('Expected sign-out to fail.');
      },
    });
  });
});
