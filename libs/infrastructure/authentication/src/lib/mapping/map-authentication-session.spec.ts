import { Result } from 'effect';
import { describe, expect, it } from 'vitest';
import { mapAuthenticationSession } from './map-authentication-session';

const makeSession = (
  email: unknown,
  userId: unknown = '00000000-0000-4000-8000-000000000001'
): unknown => ({
  user: {
    id: userId,
    email,
  },
});

describe('mapAuthenticationSession', () => {
  it('maps the application session projection', () => {
    const result = mapAuthenticationSession(
      makeSession('owner@omoikane.local'),
      'restore-session'
    );

    Result.match(result, {
      onFailure: () => {
        throw new Error('Expected session mapping to succeed.');
      },
      onSuccess: (session) => {
        expect(session).toEqual({
          userId: '00000000-0000-4000-8000-000000000001',
          email: 'owner@omoikane.local',
        });
      },
    });
  });

  it.each([undefined, null, '', '   '])(
    'rejects a session with unusable email %s',
    (email) => {
      const result = mapAuthenticationSession(
        makeSession(email),
        'restore-session'
      );

      Result.match(result, {
        onFailure: (error) => {
          expect(error).toMatchObject({
            _tag: 'AuthenticationUnavailableError',
            operation: 'restore-session',
          });
        },
        onSuccess: () => {
          throw new Error('Expected session mapping to fail.');
        },
      });
    }
  );

  it('rejects a malformed user identifier', () => {
    const result = mapAuthenticationSession(
      makeSession('owner@omoikane.local', 'not-a-uuid'),
      'restore-session'
    );

    expect(Result.isFailure(result)).toBe(true);

    if (Result.isFailure(result)) {
      expect(result.failure).toMatchObject({
        _tag: 'AuthenticationUnavailableError',
        operation: 'restore-session',
      });
    }
  });

  it.each([undefined, null, {}, { user: null }])(
    'rejects malformed provider session %j',
    (session) => {
      const result = mapAuthenticationSession(session, 'restore-session');

      expect(Result.isFailure(result)).toBe(true);

      if (Result.isFailure(result)) {
        expect(result.failure).toMatchObject({
          _tag: 'AuthenticationUnavailableError',
          operation: 'restore-session',
        });
      }
    }
  );
});
