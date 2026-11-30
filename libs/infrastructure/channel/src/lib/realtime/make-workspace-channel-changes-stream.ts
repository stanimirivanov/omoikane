import { Cause, Queue, Effect, Stream } from 'effect';
import { ChannelRepositoryUnavailableError } from '@omoikane/application/channel';
import type { WorkspaceId } from '@omoikane/domain/workspace';
import type { SupabaseChannelClient } from '../supabase-channel-client';

const workspaceChannelTopic = (workspaceId: WorkspaceId): string =>
  `workspace-channels:${workspaceId}`;

/**
 * Adapts one private workspace Broadcast topic into channel invalidations.
 *
 * The database authorizes topic receipt from the authenticated user's active
 * workspace membership. A readiness emission closes the query-before-listen
 * race; subsequent payload-minimal broadcasts invalidate the same ordinary
 * RLS-protected channel query. Interrupting the stream removes its channel.
 */
export const makeWorkspaceChannelChangesStream = (
  client: SupabaseChannelClient,
  workspaceId: WorkspaceId
): Stream.Stream<void, ChannelRepositoryUnavailableError> =>
  Stream.callback<void, ChannelRepositoryUnavailableError>(
    (queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          let releasing = false;
          let ready = false;

          const realtimeChannel = client
            .channel(workspaceChannelTopic(workspaceId), {
              config: { private: true },
            })
            .on('broadcast', { event: 'changed' }, () => {
              Queue.offerUnsafe(queue, undefined);
            })
            .subscribe((status, error) => {
              if (status === 'SUBSCRIBED' && !ready) {
                ready = true;
                Queue.offerUnsafe(queue, undefined);
                return;
              }

              const failed =
                status === 'CHANNEL_ERROR' ||
                status === 'TIMED_OUT' ||
                (status === 'CLOSED' && !releasing);

              if (failed) {
                Queue.failCauseUnsafe(
                  queue,
                  Cause.fail(
                    new ChannelRepositoryUnavailableError({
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
      bufferSize: 16,
      strategy: 'sliding',
    }
  );
