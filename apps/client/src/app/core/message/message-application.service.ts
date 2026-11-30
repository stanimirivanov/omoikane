import { Injectable } from '@angular/core';
import { Effect, Result, Fiber, Stream } from 'effect';
import {
  createMessage,
  deleteMessage,
  editMessage,
  getChannelMessage,
  listChannelMessages,
  listMessageRevisions,
  listWorkspaceChannelUnreadCounts,
  markChannelRead,
  observeChannelMessages,
  observeWorkspaceChannelUnreadCounts,
  searchWorkspaceMessages,
  type CreateMessageError,
  type CreateMessageInput,
  type DeleteMessageError,
  type DeleteMessageInput,
  type EditMessageError,
  type EditMessageInput,
  type GetChannelMessageInput,
  type ListChannelMessagesError,
  type ListChannelMessagesInput,
  type ListMessageRevisionsError,
  type ListMessageRevisionsInput,
  type MessagePage,
  type MessageRevisionPage,
  type MessageChange,
  type ObserveChannelMessagesError,
  type ObserveWorkspaceChannelUnreadCountsError,
  type SearchWorkspaceMessagesError,
  type SearchWorkspaceMessagesInput,
  type WorkspaceMessageSearchResult,
  type MessageRepositoryError,
  type ChannelUnreadCount,
  type MarkChannelReadInput,
} from '@omoikane/application/message';
import type { ChannelId } from '@omoikane/domain/channel';
import type { Message } from '@omoikane/domain/message';
import type { WorkspaceId } from '@omoikane/domain/workspace';
import { applicationRuntime } from '../effect/application-runtime';

/**
 * Angular boundary for message application use cases.
 *
 * This service executes lazy application Effects through the shared managed
 * runtime. Expected application failures are returned as `Result` values, so
 * presentation code never has to catch typed failures as unknown rejected
 * Promise reasons.
 */
@Injectable({
  providedIn: 'root',
})
export class MessageApplicationService {
  listWorkspaceChannelUnreadCounts(
    workspaceId: WorkspaceId
  ): Promise<
    Result.Result<readonly ChannelUnreadCount[], MessageRepositoryError>
  > {
    return applicationRuntime.runPromise(
      listWorkspaceChannelUnreadCounts(workspaceId).pipe(Effect.result)
    );
  }

  markChannelRead(
    input: MarkChannelReadInput
  ): Promise<Result.Result<void, MessageRepositoryError>> {
    return applicationRuntime.runPromise(
      markChannelRead(input).pipe(Effect.result)
    );
  }

  searchWorkspaceMessages(
    input: SearchWorkspaceMessagesInput
  ): Promise<
    Result.Result<
      readonly WorkspaceMessageSearchResult[],
      SearchWorkspaceMessagesError
    >
  > {
    return applicationRuntime.runPromise(
      searchWorkspaceMessages(input).pipe(Effect.result)
    );
  }

  getChannelMessage(
    input: GetChannelMessageInput
  ): Promise<Result.Result<Message, MessageRepositoryError>> {
    return applicationRuntime.runPromise(
      getChannelMessage(input).pipe(Effect.result)
    );
  }

  listChannelMessages(
    input: ListChannelMessagesInput
  ): Promise<Result.Result<MessagePage, ListChannelMessagesError>> {
    return applicationRuntime.runPromise(
      listChannelMessages(input).pipe(Effect.result)
    );
  }

  listMessageRevisions(
    input: ListMessageRevisionsInput
  ): Promise<Result.Result<MessageRevisionPage, ListMessageRevisionsError>> {
    return applicationRuntime.runPromise(
      listMessageRevisions(input).pipe(Effect.result)
    );
  }

  createMessage(
    input: CreateMessageInput
  ): Promise<Result.Result<Message, CreateMessageError>> {
    return applicationRuntime.runPromise(
      createMessage(input).pipe(Effect.result)
    );
  }

  editMessage(
    input: EditMessageInput
  ): Promise<Result.Result<Message, EditMessageError>> {
    return applicationRuntime.runPromise(
      editMessage(input).pipe(Effect.result)
    );
  }

  deleteMessage(
    input: DeleteMessageInput
  ): Promise<Result.Result<Message, DeleteMessageError>> {
    return applicationRuntime.runPromise(
      deleteMessage(input).pipe(Effect.result)
    );
  }

  /**
   * Starts a scoped stream of authoritative changes for one channel.
   *
   * The returned cleanup function interrupts the Effect Fiber, which releases
   * the underlying Supabase Realtime channel.
   */
  observeChannelMessages(
    channelId: ChannelId,
    onChange: (change: MessageChange) => void,
    onError: (error: ObserveChannelMessagesError) => void
  ): () => void {
    const program = observeChannelMessages({ channelId }).pipe(
      Stream.runForEach((change) =>
        Effect.sync(() => {
          onChange(change);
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
   * Starts authoritative unread-count reconciliation for one workspace.
   *
   * The first callback follows provider subscription readiness; later
   * callbacks follow database invalidations. Cleanup interrupts the Fiber and
   * releases both underlying private Supabase channels.
   */
  observeWorkspaceChannelUnreadCounts(
    workspaceId: WorkspaceId,
    onCounts: (counts: readonly ChannelUnreadCount[]) => void,
    onError: (error: ObserveWorkspaceChannelUnreadCountsError) => void
  ): () => void {
    const program = observeWorkspaceChannelUnreadCounts({ workspaceId }).pipe(
      Stream.runForEach((counts) =>
        Effect.sync(() => {
          onCounts(counts);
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
}
