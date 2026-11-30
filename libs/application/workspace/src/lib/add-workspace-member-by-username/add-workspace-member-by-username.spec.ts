import { Effect, Result, Layer, Schema } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import {
  ProfileRepositoryTag,
  ProfileRepositoryUnavailableError,
  type ProfileRepository,
} from '@omoikane/application/profile';
import { ProfileIdSchema, type Profile } from '@omoikane/domain/profile';
import type { WorkspaceMember } from '@omoikane/domain/workspace';
import {
  WorkspaceMemberAlreadyActiveError,
  type AddWorkspaceMemberCommand,
} from '../repository';
import { makeAddWorkspaceMemberRepository, workspace } from '../testing';
import { addWorkspaceMemberByUsername } from './add-workspace-member-by-username';

const candidateProfile: Profile = {
  id: Schema.decodeUnknownSync(ProfileIdSchema)(
    '00000000-0000-4000-8000-000000000020'
  ),
  username: 'Candidate',
  displayName: 'Candidate Member',
  avatarUrl: null,
  status: 'active',
};

const addedMember: WorkspaceMember = {
  workspaceId: workspace.id,
  profileId: candidateProfile.id,
  role: 'member',
};

const makeProfileLookupRepository = (
  implementation: ProfileRepository['findActiveByUsername']
) => {
  const findActiveByUsername = vi.fn(implementation);
  const repository: ProfileRepository = {
    findActiveByUsername,
    findCurrentById: () =>
      Effect.die(new Error('Unexpected findCurrentById call')),
    updateCurrent: () => Effect.die(new Error('Unexpected updateCurrent call')),
    listCurrentByIds: () =>
      Effect.die(new Error('Unexpected listCurrentByIds call')),
  };

  return {
    findActiveByUsername,
    repositoryLayer: Layer.succeed(ProfileRepositoryTag, repository),
  };
};

describe('addWorkspaceMemberByUsername', () => {
  it('resolves the normalized username and activates the profile as a member', async () => {
    const profileStub = makeProfileLookupRepository(() =>
      Effect.succeed(candidateProfile)
    );
    const workspaceStub = makeAddWorkspaceMemberRepository(() =>
      Effect.succeed(addedMember)
    );
    const layer = Layer.merge(
      profileStub.repositoryLayer,
      workspaceStub.repositoryLayer
    );

    const result = await Effect.runPromise(
      addWorkspaceMemberByUsername({
        workspaceId: `  ${workspace.id}  `,
        username: '  Candidate  ',
      }).pipe(Effect.provide(layer))
    );

    expect(profileStub.findActiveByUsername).toHaveBeenCalledExactlyOnceWith(
      'Candidate'
    );
    expect(workspaceStub.addMember).toHaveBeenCalledExactlyOnceWith({
      workspaceId: workspace.id,
      profileId: candidateProfile.id,
    } satisfies AddWorkspaceMemberCommand);
    expect(result).toEqual({ member: addedMember, profile: candidateProfile });
  });

  it.each([
    ['null input', null, 'workspaceId'],
    ['undefined input', undefined, 'workspaceId'],
    [
      'invalid workspace identity',
      { workspaceId: 'not-a-workspace-id', username: 'candidate' },
      'workspaceId',
    ],
    ['missing username', { workspaceId: workspace.id }, 'username'],
    [
      'blank username',
      { workspaceId: workspace.id, username: '   ' },
      'username',
    ],
    [
      'non-string username',
      { workspaceId: workspace.id, username: 42 },
      'username',
    ],
  ])('rejects %s before repository access', async (_label, input, field) => {
    const profileStub = makeProfileLookupRepository(() =>
      Effect.succeed(candidateProfile)
    );
    const workspaceStub = makeAddWorkspaceMemberRepository(() =>
      Effect.succeed(addedMember)
    );
    const layer = Layer.merge(
      profileStub.repositoryLayer,
      workspaceStub.repositoryLayer
    );

    const result = await Effect.runPromise(
      addWorkspaceMemberByUsername(input).pipe(
        Effect.provide(layer),
        Effect.result
      )
    );

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure).toMatchObject({
        _tag: 'InvalidWorkspaceMemberAdditionInputError',
        field,
      });
    }
    expect(profileStub.findActiveByUsername).not.toHaveBeenCalled();
    expect(workspaceStub.addMember).not.toHaveBeenCalled();
  });

  it('fails explicitly when the username has no active profile', async () => {
    const profileStub = makeProfileLookupRepository(() => Effect.succeed(null));
    const workspaceStub = makeAddWorkspaceMemberRepository(() =>
      Effect.succeed(addedMember)
    );
    const layer = Layer.merge(
      profileStub.repositoryLayer,
      workspaceStub.repositoryLayer
    );

    const result = await Effect.runPromise(
      addWorkspaceMemberByUsername({
        workspaceId: workspace.id,
        username: 'missing',
      }).pipe(Effect.provide(layer), Effect.result)
    );

    expect(Result.isFailure(result)).toBe(true);
    if (Result.isFailure(result)) {
      expect(result.failure).toMatchObject({
        _tag: 'WorkspaceMemberCandidateNotFoundError',
        username: 'missing',
      });
    }
    expect(workspaceStub.addMember).not.toHaveBeenCalled();
  });

  it('preserves profile lookup failures', async () => {
    const failure = new ProfileRepositoryUnavailableError({
      cause: new Error('Profiles unavailable'),
    });
    const profileStub = makeProfileLookupRepository(() => Effect.fail(failure));
    const workspaceStub = makeAddWorkspaceMemberRepository(() =>
      Effect.succeed(addedMember)
    );
    const layer = Layer.merge(
      profileStub.repositoryLayer,
      workspaceStub.repositoryLayer
    );

    const result = await Effect.runPromise(
      addWorkspaceMemberByUsername({
        workspaceId: workspace.id,
        username: 'candidate',
      }).pipe(Effect.provide(layer), Effect.result)
    );

    expect(result).toEqual(Result.fail(failure));
    expect(workspaceStub.addMember).not.toHaveBeenCalled();
  });

  it('preserves an already-active membership failure', async () => {
    const failure = new WorkspaceMemberAlreadyActiveError({
      workspaceId: workspace.id,
      profileId: candidateProfile.id,
    });
    const profileStub = makeProfileLookupRepository(() =>
      Effect.succeed(candidateProfile)
    );
    const workspaceStub = makeAddWorkspaceMemberRepository(() =>
      Effect.fail(failure)
    );
    const layer = Layer.merge(
      profileStub.repositoryLayer,
      workspaceStub.repositoryLayer
    );

    const result = await Effect.runPromise(
      addWorkspaceMemberByUsername({
        workspaceId: workspace.id,
        username: 'candidate',
      }).pipe(Effect.provide(layer), Effect.result)
    );

    expect(result).toEqual(Result.fail(failure));
  });
});
