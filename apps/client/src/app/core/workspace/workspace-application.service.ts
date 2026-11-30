import { Injectable } from '@angular/core';
import { Effect, Result, Fiber, Stream } from 'effect';
import {
  acceptWorkspaceInvitation,
  archiveWorkspace,
  cancelWorkspaceInvitation,
  changeWorkspaceMemberRole,
  createWorkspace,
  declineWorkspaceInvitation,
  inviteWorkspaceMemberByUsername,
  listPendingWorkspaceInvitations,
  listPendingWorkspaceInvitationsForOwner,
  listAccessibleWorkspaces,
  listArchivedWorkspaces,
  observeAccessibleWorkspaces,
  observeWorkspacePresence,
  listWorkspaceMembers,
  leaveWorkspace,
  removeWorkspaceMember,
  restoreWorkspace,
  suspendWorkspaceMember,
  updateWorkspace,
  type AcceptWorkspaceInvitationError,
  type AcceptWorkspaceInvitationInput,
  type ArchiveWorkspaceError,
  type ArchiveWorkspaceInput,
  type CancelWorkspaceInvitationError,
  type CancelWorkspaceInvitationInput,
  type ChangeWorkspaceMemberRoleError,
  type ChangeWorkspaceMemberRoleInput,
  type CreateWorkspaceError,
  type CreateWorkspaceInput,
  type DeclineWorkspaceInvitationError,
  type DeclineWorkspaceInvitationInput,
  type InviteWorkspaceMemberByUsernameError,
  type InviteWorkspaceMemberByUsernameInput,
  type PendingWorkspaceInvitation,
  type PendingWorkspaceInvitationForOwner,
  type ListPendingWorkspaceInvitationsForOwnerError,
  type ListPendingWorkspaceInvitationsForOwnerInput,
  type WorkspaceInvitationRepositoryReadError,
  type LeaveWorkspaceError,
  type LeaveWorkspaceInput,
  type RemoveWorkspaceMemberError,
  type RemoveWorkspaceMemberInput,
  type RestoreWorkspaceError,
  type RestoreWorkspaceInput,
  type SuspendWorkspaceMemberError,
  type SuspendWorkspaceMemberInput,
  type ListWorkspaceMembersError,
  type WorkspaceMemberCursor,
  type WorkspaceMemberPage,
  type WorkspaceRepositoryReadError,
  type InvalidWorkspacePresenceInputError,
  type WorkspacePresenceUnavailableError,
  type UpdateWorkspaceError,
  type UpdateWorkspaceInput,
} from '@omoikane/application/workspace';
import type {
  ArchivedWorkspace,
  Workspace,
  WorkspaceId,
  WorkspaceInvitation,
  WorkspaceMember,
} from '@omoikane/domain/workspace';
import type { ProfileId } from '@omoikane/domain/profile';
import { applicationRuntime } from '../effect/application-runtime';

/**
 * Angular execution boundary for workspace application programs.
 *
 * The application use case remains a lazy Effect. This service runs it through
 * the shared managed runtime and exposes an Angular-friendly Promise. Turning
 * the typed failure channel into `Result` keeps expected repository failures
 * as values instead of rejected Promises.
 */
@Injectable({
  providedIn: 'root',
})
export class WorkspaceApplicationService {
  /**
   * Archives one workspace using provider-session authorization.
   */
  archiveWorkspace(
    input: ArchiveWorkspaceInput
  ): Promise<Result.Result<void, ArchiveWorkspaceError>> {
    return applicationRuntime.runPromise(
      archiveWorkspace(input).pipe(Effect.result)
    );
  }

  /** Restores one archived workspace using provider-session authorization. */
  restoreWorkspace(
    input: RestoreWorkspaceInput
  ): Promise<Result.Result<Workspace, RestoreWorkspaceError>> {
    return applicationRuntime.runPromise(
      restoreWorkspace(input).pipe(Effect.result)
    );
  }

  /**
   * Lists active workspaces visible to the authenticated user.
   */
  listAccessibleWorkspaces(): Promise<
    Result.Result<readonly Workspace[], WorkspaceRepositoryReadError>
  > {
    return applicationRuntime.runPromise(
      listAccessibleWorkspaces.pipe(Effect.result)
    );
  }

  /** Lists archived workspaces without admitting them to active navigation. */
  listArchivedWorkspaces(): Promise<
    Result.Result<readonly ArchivedWorkspace[], WorkspaceRepositoryReadError>
  > {
    return applicationRuntime.runPromise(
      listArchivedWorkspaces.pipe(Effect.result)
    );
  }

  /**
   * Starts a private observation of authoritative accessible-workspace
   * snapshots for the authenticated user.
   *
   * The returned cleanup function interrupts the Effect Fiber, which releases
   * the underlying Supabase Realtime channel.
   */
  observeAccessibleWorkspaces(
    onWorkspaces: (workspaces: readonly Workspace[]) => void,
    onError: (error: WorkspaceRepositoryReadError) => void
  ): () => void {
    const program = observeAccessibleWorkspaces.pipe(
      Stream.runForEach((workspaces) =>
        Effect.sync(() => {
          onWorkspaces(workspaces);
        })
      ),
      Effect.catch((error) =>
        Effect.sync(() => {
          onError(error);
        })
      )
    );
    const fiber = applicationRuntime.runFork(program);

    return () => {
      void applicationRuntime.runPromise(Fiber.interrupt(fiber));
    };
  }

  /**
   * Tracks the authenticated profile and observes advisory online identities
   * for one selected workspace.
   *
   * The cleanup function interrupts the Effect Fiber and releases the private
   * Supabase Presence channel.
   */
  observeWorkspacePresence(
    workspaceId: WorkspaceId,
    onPresence: (profileIds: readonly ProfileId[]) => void,
    onError: (
      error:
        | InvalidWorkspacePresenceInputError
        | WorkspacePresenceUnavailableError
    ) => void
  ): () => void {
    const program = observeWorkspacePresence({ workspaceId }).pipe(
      Stream.runForEach((profileIds) =>
        Effect.sync(() => {
          onPresence(profileIds);
        })
      ),
      Effect.catch((error) =>
        Effect.sync(() => {
          onError(error);
        })
      )
    );
    const fiber = applicationRuntime.runFork(program);

    return () => {
      void applicationRuntime.runPromise(Fiber.interrupt(fiber));
    };
  }

  /**
   * Lists active members visible in one selected workspace.
   */
  listWorkspaceMembers(
    workspaceId: WorkspaceId,
    after?: WorkspaceMemberCursor
  ): Promise<Result.Result<WorkspaceMemberPage, ListWorkspaceMembersError>> {
    return applicationRuntime.runPromise(
      listWorkspaceMembers({ workspaceId, after }).pipe(Effect.result)
    );
  }

  /**
   * Removes the authenticated user's own active workspace membership.
   */
  leaveWorkspace(
    input: LeaveWorkspaceInput
  ): Promise<Result.Result<void, LeaveWorkspaceError>> {
    return applicationRuntime.runPromise(
      leaveWorkspace(input).pipe(Effect.result)
    );
  }

  /**
   * Changes one active workspace member's role using session authorization.
   */
  changeWorkspaceMemberRole(
    input: ChangeWorkspaceMemberRoleInput
  ): Promise<Result.Result<WorkspaceMember, ChangeWorkspaceMemberRoleError>> {
    return applicationRuntime.runPromise(
      changeWorkspaceMemberRole(input).pipe(Effect.result)
    );
  }

  /**
   * Removes one active workspace member using session authorization.
   */
  removeWorkspaceMember(
    input: RemoveWorkspaceMemberInput
  ): Promise<Result.Result<void, RemoveWorkspaceMemberError>> {
    return applicationRuntime.runPromise(
      removeWorkspaceMember(input).pipe(Effect.result)
    );
  }

  /**
   * Suspends one active workspace member using session authorization.
   */
  suspendWorkspaceMember(
    input: SuspendWorkspaceMemberInput
  ): Promise<Result.Result<void, SuspendWorkspaceMemberError>> {
    return applicationRuntime.runPromise(
      suspendWorkspaceMember(input).pipe(Effect.result)
    );
  }

  /**
   * Creates a workspace owned by the authenticated user.
   */
  createWorkspace(
    input: CreateWorkspaceInput
  ): Promise<Result.Result<Workspace, CreateWorkspaceError>> {
    return applicationRuntime.runPromise(
      createWorkspace(input).pipe(Effect.result)
    );
  }

  /**
   * Replaces one active workspace's mutable details using session authorization.
   */
  updateWorkspace(
    input: UpdateWorkspaceInput
  ): Promise<Result.Result<Workspace, UpdateWorkspaceError>> {
    return applicationRuntime.runPromise(
      updateWorkspace(input).pipe(Effect.result)
    );
  }

  /** Creates a pending invitation for one exact active username. */
  inviteWorkspaceMemberByUsername(
    input: InviteWorkspaceMemberByUsernameInput
  ): Promise<
    Result.Result<WorkspaceInvitation, InviteWorkspaceMemberByUsernameError>
  > {
    return applicationRuntime.runPromise(
      inviteWorkspaceMemberByUsername(input).pipe(Effect.result)
    );
  }

  /** Lists pending invitations addressed to the authenticated user. */
  listPendingWorkspaceInvitations(): Promise<
    Result.Result<
      readonly PendingWorkspaceInvitation[],
      WorkspaceInvitationRepositoryReadError
    >
  > {
    return applicationRuntime.runPromise(
      listPendingWorkspaceInvitations.pipe(Effect.result)
    );
  }

  /** Accepts one pending invitation as its authenticated recipient. */
  acceptWorkspaceInvitation(
    input: AcceptWorkspaceInvitationInput
  ): Promise<Result.Result<WorkspaceMember, AcceptWorkspaceInvitationError>> {
    return applicationRuntime.runPromise(
      acceptWorkspaceInvitation(input).pipe(Effect.result)
    );
  }

  /** Declines one pending invitation as its authenticated recipient. */
  declineWorkspaceInvitation(
    input: DeclineWorkspaceInvitationInput
  ): Promise<Result.Result<void, DeclineWorkspaceInvitationError>> {
    return applicationRuntime.runPromise(
      declineWorkspaceInvitation(input).pipe(Effect.result)
    );
  }

  /** Lists pending invitations managed by an active selected-workspace owner. */
  listPendingWorkspaceInvitationsForOwner(
    input: ListPendingWorkspaceInvitationsForOwnerInput
  ): Promise<
    Result.Result<
      readonly PendingWorkspaceInvitationForOwner[],
      ListPendingWorkspaceInvitationsForOwnerError
    >
  > {
    return applicationRuntime.runPromise(
      listPendingWorkspaceInvitationsForOwner(input).pipe(Effect.result)
    );
  }

  /** Cancels one pending invitation using its workspace owner's authority. */
  cancelWorkspaceInvitation(
    input: CancelWorkspaceInvitationInput
  ): Promise<Result.Result<void, CancelWorkspaceInvitationError>> {
    return applicationRuntime.runPromise(
      cancelWorkspaceInvitation(input).pipe(Effect.result)
    );
  }
}
