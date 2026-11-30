import { Result, Schema } from 'effect';
import { ProfileIdSchema, type ProfileId } from '@omoikane/domain/profile';
import { WorkspacePresenceUnavailableError } from '@omoikane/application/workspace';

const PresenceStateSchema = Schema.Record(
  Schema.String,
  Schema.Array(Schema.Unknown)
);

/**
 * Maps provider Presence keys into a stable, distinct profile-id snapshot.
 *
 * The outer state shape is validated. Invalid individual keys are ignored so
 * one malformed advisory entry cannot disconnect every legitimate observer.
 * Presence remains display-only and is never an authorization source.
 */
export const mapWorkspacePresenceState = (
  state: unknown
): Result.Result<readonly ProfileId[], WorkspacePresenceUnavailableError> =>
  Schema.decodeUnknownResult(PresenceStateSchema)(state).pipe(
    Result.mapError(
      (cause) => new WorkspacePresenceUnavailableError({ cause })
    ),
    Result.map((presenceState) => {
      const profileIds = Object.keys(presenceState).flatMap((key) => {
        const decoded = Schema.decodeUnknownResult(ProfileIdSchema)(key);
        return Result.isSuccess(decoded) ? [decoded.success] : [];
      });

      return [...new Set(profileIds)].sort();
    })
  );
