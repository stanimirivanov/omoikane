import { Cause, Queue, Effect, Result, Stream } from 'effect';
import {
  MessageRepositoryUnavailableError,
  type MessageChangeNotification,
  type MessageRepositoryError,
} from '@omoikane/application/message';
import type { ChannelId } from '@omoikane/domain/channel';
import type { Database } from '@omoikane/shared/database';
import { mapMessageHeadChange } from '../mapping';
import type { SupabaseMessageClient } from '../supabase-message-client';

type MessageHeadRow = Database['public']['Tables']['message_heads']['Row'];

/**
 * Adapts channel-filtered Supabase Postgres Changes into a scoped Effect
 * stream.
 *
 * Starting the stream creates one Realtime channel. Interrupting it marks the
 * channel as intentionally closing and removes it from the shared Supabase
 * client, so channel navigation cannot leak listeners.
 */
export const makeMessageChangesStream = (
  client: SupabaseMessageClient,
  channelId: ChannelId
): Stream.Stream<MessageChangeNotification, MessageRepositoryError> =>
  Stream.callback<MessageChangeNotification, MessageRepositoryError>(
    (queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          let releasing = false;

          const realtimeChannel = client
            .channel(`message-heads:${channelId}`)
            .on<MessageHeadRow>(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'message_heads',
                filter: `channel_id=eq.${channelId}`,
              },
              (payload) => {
                const mapped = mapMessageHeadChange(payload, channelId);

                Result.match(mapped, {
                  onFailure: (error) => {
                    Queue.failCauseUnsafe(queue, Cause.fail(error));
                  },
                  onSuccess: (notification) => {
                    Queue.offerUnsafe(queue, notification);
                  },
                });
              }
            )
            .subscribe((status, error) => {
              const failed =
                status === 'CHANNEL_ERROR' ||
                status === 'TIMED_OUT' ||
                (status === 'CLOSED' && !releasing);

              if (failed) {
                Queue.failCauseUnsafe(
                  queue,
                  Cause.fail(
                    new MessageRepositoryUnavailableError({
                      operation: 'read',
                      cause:
                        error ??
                        new Error(`Realtime channel changed to ${status}.`),
                    })
                  )
                );
              }
            });

          return {
            realtimeChannel,
            markReleasing: () => {
              releasing = true;
            },
          };
        }),
        ({ realtimeChannel, markReleasing }) => {
          markReleasing();

          return Effect.tryPromise({
            try: () => client.removeChannel(realtimeChannel),
            catch: () => undefined,
          }).pipe(Effect.ignore);
        }
      ),
    {
      bufferSize: 64,
      strategy: 'sliding',
    }
  );
