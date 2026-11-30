import { Injectable } from '@angular/core';
import { Effect, Result } from 'effect';
import {
  getCurrentProfile,
  updateCurrentProfile,
  listCurrentProfiles,
  type GetCurrentProfileError,
  type UpdateCurrentProfileError,
  type UpdateCurrentProfileInput,
  type ListCurrentProfilesError,
} from '@omoikane/application/profile';
import type { Profile, ProfileId } from '@omoikane/domain/profile';
import { applicationRuntime } from '../effect/application-runtime';

/**
 * Angular execution boundary for current-profile application programs.
 *
 * The service owns Effect execution only. Profile validation, lookup, and
 * failure semantics remain in the application and infrastructure libraries.
 */
@Injectable({
  providedIn: 'root',
})
export class ProfileApplicationService {
  /**
   * Loads the profile belonging to an authenticated session user.
   *
   * The session identifier enters the use case as unknown boundary data and is
   * validated before repository access. Expected failures are returned as an
   * `Result`, so the feature store does not handle rejected Promises.
   */
  getCurrentProfile(
    userId: string
  ): Promise<Result.Result<Profile, GetCurrentProfileError>> {
    return applicationRuntime.runPromise(
      getCurrentProfile({ userId }).pipe(Effect.result)
    );
  }

  /**
   * Updates the editable fields of the provider-authenticated profile.
   */
  updateCurrentProfile(
    input: UpdateCurrentProfileInput
  ): Promise<Result.Result<Profile, UpdateCurrentProfileError>> {
    return applicationRuntime.runPromise(
      updateCurrentProfile(input).pipe(Effect.result)
    );
  }

  /**
   * Loads current profiles for stable identities in one batch.
   *
   * RLS may omit identities that are not visible to the current session.
   */
  listCurrentProfiles(
    profileIds: readonly ProfileId[]
  ): Promise<Result.Result<readonly Profile[], ListCurrentProfilesError>> {
    return applicationRuntime.runPromise(
      listCurrentProfiles({ profileIds }).pipe(Effect.result)
    );
  }
}
