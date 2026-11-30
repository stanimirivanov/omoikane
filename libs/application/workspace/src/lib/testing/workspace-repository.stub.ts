import { Effect, Layer, Stream } from 'effect';
import { vi } from 'vitest';
import {
  WorkspaceRepositoryTag,
  type WorkspaceRepository,
} from '../repository';

export const makeWorkspaceRepositoryStub = (
  overrides: Partial<WorkspaceRepository> = {}
): WorkspaceRepository => ({
  accessChanges: () =>
    Stream.die(
      new Error('Unexpected WorkspaceRepository.accessChanges call in test')
    ),
  archive: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.archive call in test')
    ),
  restore: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.restore call in test')
    ),
  addMember: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.addMember call in test')
    ),
  listAccessible: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.listAccessible call in test')
    ),
  listArchived: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.listArchived call in test')
    ),
  listActiveMembers: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.listActiveMembers call in test')
    ),
  leave: () =>
    Effect.die(new Error('Unexpected WorkspaceRepository.leave call in test')),
  inviteMember: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.inviteMember call in test')
    ),
  listPendingInvitations: () =>
    Effect.die(
      new Error(
        'Unexpected WorkspaceRepository.listPendingInvitations call in test'
      )
    ),
  acceptInvitation: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.acceptInvitation call in test')
    ),
  declineInvitation: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.declineInvitation call in test')
    ),
  listPendingInvitationsForWorkspace: () =>
    Effect.die(
      new Error(
        'Unexpected WorkspaceRepository.listPendingInvitationsForWorkspace call in test'
      )
    ),
  cancelInvitation: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.cancelInvitation call in test')
    ),
  create: () =>
    Effect.die(new Error('Unexpected WorkspaceRepository.create call in test')),
  changeMemberRole: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.changeMemberRole call in test')
    ),
  removeMember: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.removeMember call in test')
    ),
  suspendMember: () =>
    Effect.die(
      new Error('Unexpected WorkspaceRepository.suspendMember call in test')
    ),
  update: () =>
    Effect.die(new Error('Unexpected WorkspaceRepository.update call in test')),
  ...overrides,
});

export const makeWorkspaceRepositoryLayer = (
  overrides: Partial<WorkspaceRepository> = {}
): Layer.Layer<WorkspaceRepository> =>
  Layer.succeed(WorkspaceRepositoryTag, makeWorkspaceRepositoryStub(overrides));

export const makeAddWorkspaceMemberRepository = (
  implementation: WorkspaceRepository['addMember']
) => {
  const addMember = vi.fn(implementation);

  return {
    addMember,
    repositoryLayer: makeWorkspaceRepositoryLayer({ addMember }),
  };
};

export const makeArchiveWorkspaceRepository = (
  implementation: WorkspaceRepository['archive']
) => {
  const archive = vi.fn(implementation);

  return {
    archive,
    repositoryLayer: makeWorkspaceRepositoryLayer({ archive }),
  };
};

export const makeRestoreWorkspaceRepository = (
  implementation: WorkspaceRepository['restore']
) => {
  const restore = vi.fn(implementation);

  return {
    restore,
    repositoryLayer: makeWorkspaceRepositoryLayer({ restore }),
  };
};

export const makeListAccessibleWorkspaceRepository = (
  implementation: WorkspaceRepository['listAccessible']
) => {
  const listAccessible = vi.fn(implementation);

  return {
    listAccessible,
    repositoryLayer: makeWorkspaceRepositoryLayer({ listAccessible }),
  };
};

export const makeListArchivedWorkspaceRepository = (
  implementation: WorkspaceRepository['listArchived']
) => {
  const listArchived = vi.fn(implementation);

  return {
    listArchived,
    repositoryLayer: makeWorkspaceRepositoryLayer({ listArchived }),
  };
};

export const makeCreateWorkspaceRepository = (
  implementation: WorkspaceRepository['create']
) => {
  const create = vi.fn(implementation);

  return {
    create,
    repositoryLayer: makeWorkspaceRepositoryLayer({ create }),
  };
};

export const makeUpdateWorkspaceRepository = (
  implementation: WorkspaceRepository['update']
) => {
  const update = vi.fn(implementation);

  return {
    update,
    repositoryLayer: makeWorkspaceRepositoryLayer({ update }),
  };
};

export const makeListWorkspaceMembersRepository = (
  implementation: WorkspaceRepository['listActiveMembers']
) => {
  const listActiveMembers = vi.fn(implementation);

  return {
    listActiveMembers,
    repositoryLayer: makeWorkspaceRepositoryLayer({ listActiveMembers }),
  };
};

export const makeLeaveWorkspaceRepository = (
  implementation: WorkspaceRepository['leave']
) => {
  const leave = vi.fn(implementation);

  return {
    leave,
    repositoryLayer: makeWorkspaceRepositoryLayer({ leave }),
  };
};

export const makeChangeWorkspaceMemberRoleRepository = (
  implementation: WorkspaceRepository['changeMemberRole']
) => {
  const changeMemberRole = vi.fn(implementation);

  return {
    changeMemberRole,
    repositoryLayer: makeWorkspaceRepositoryLayer({ changeMemberRole }),
  };
};

export const makeRemoveWorkspaceMemberRepository = (
  implementation: WorkspaceRepository['removeMember']
) => {
  const removeMember = vi.fn(implementation);

  return {
    removeMember,
    repositoryLayer: makeWorkspaceRepositoryLayer({ removeMember }),
  };
};

export const makeSuspendWorkspaceMemberRepository = (
  implementation: WorkspaceRepository['suspendMember']
) => {
  const suspendMember = vi.fn(implementation);

  return {
    suspendMember,
    repositoryLayer: makeWorkspaceRepositoryLayer({ suspendMember }),
  };
};

export const makeInviteWorkspaceMemberRepository = (
  implementation: WorkspaceRepository['inviteMember']
) => {
  const inviteMember = vi.fn(implementation);

  return {
    inviteMember,
    repositoryLayer: makeWorkspaceRepositoryLayer({ inviteMember }),
  };
};

export const makeListPendingWorkspaceInvitationsRepository = (
  implementation: WorkspaceRepository['listPendingInvitations']
) => {
  const listPendingInvitations = vi.fn(implementation);

  return {
    listPendingInvitations,
    repositoryLayer: makeWorkspaceRepositoryLayer({ listPendingInvitations }),
  };
};

export const makeAcceptWorkspaceInvitationRepository = (
  implementation: WorkspaceRepository['acceptInvitation']
) => {
  const acceptInvitation = vi.fn(implementation);

  return {
    acceptInvitation,
    repositoryLayer: makeWorkspaceRepositoryLayer({ acceptInvitation }),
  };
};

export const makeDeclineWorkspaceInvitationRepository = (
  implementation: WorkspaceRepository['declineInvitation']
) => {
  const declineInvitation = vi.fn(implementation);

  return {
    declineInvitation,
    repositoryLayer: makeWorkspaceRepositoryLayer({ declineInvitation }),
  };
};

export const makeListPendingWorkspaceInvitationsForOwnerRepository = (
  implementation: WorkspaceRepository['listPendingInvitationsForWorkspace']
) => {
  const listPendingInvitationsForWorkspace = vi.fn(implementation);

  return {
    listPendingInvitationsForWorkspace,
    repositoryLayer: makeWorkspaceRepositoryLayer({
      listPendingInvitationsForWorkspace,
    }),
  };
};

export const makeCancelWorkspaceInvitationRepository = (
  implementation: WorkspaceRepository['cancelInvitation']
) => {
  const cancelInvitation = vi.fn(implementation);

  return {
    cancelInvitation,
    repositoryLayer: makeWorkspaceRepositoryLayer({ cancelInvitation }),
  };
};
