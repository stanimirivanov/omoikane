import { Effect, Result, PubSub, Schema, Stream, type Scope } from 'effect';
import {
  ChannelTypingUnavailableError,
  type ChannelTypingConnection,
  type ChannelTypingEvent,
} from '@omoikane/application/channel';
import type { ChannelId } from '@omoikane/domain/channel';
import { ProfileIdSchema } from '@omoikane/domain/profile';
import { mapChannelTypingEvent } from '../mapping';
import type { SupabaseChannelClient } from '../supabase-channel-client';

const channelTypingTopic = (channelId: ChannelId): string =>
  `channel-typing:${channelId}`;

/** Opens one scoped private Broadcast connection for advisory typing events. */
export const makeChannelTypingConnection = (
  client: SupabaseChannelClient,
  channelId: ChannelId
): Effect.Effect<
  ChannelTypingConnection,
  ChannelTypingUnavailableError,
  Scope.Scope
> =>
  Effect.gen(function* () {
    const { data, error } = yield* Effect.tryPromise({
      try: () => client.auth.getUser(),
      catch: (cause) => new ChannelTypingUnavailableError({ cause }),
    });
    if (error)
      return yield* new ChannelTypingUnavailableError({ cause: error });
    const profileId = yield* Schema.decodeUnknownEffect(ProfileIdSchema)(
      data.user?.id
    ).pipe(
      Effect.mapError((cause) => new ChannelTypingUnavailableError({ cause }))
    );
    const events =
      yield* PubSub.sliding<
        Result.Result<ChannelTypingEvent, ChannelTypingUnavailableError>
      >(64);

    let state: 'connecting' | 'ready' | 'closed' = 'connecting';
    // Own the channel before waiting for the provider's readiness callback.
    const realtimeChannel = yield* Effect.acquireRelease(
      Effect.sync(() =>
        client.channel(channelTypingTopic(channelId), {
          config: { private: true, broadcast: { ack: true, self: false } },
        })
      ),
      (channel) => {
        state = 'closed';
        return Effect.tryPromise(() => client.removeChannel(channel)).pipe(
          Effect.ignore
        );
      }
    );

    yield* Effect.callback<void, ChannelTypingUnavailableError>((resume) => {
      realtimeChannel
        .on('broadcast', { event: 'typing' }, (payload) => {
          if (state === 'ready') {
            PubSub.publishUnsafe(
              events,
              mapChannelTypingEvent(payload, channelId)
            );
          }
        })
        .subscribe((status, channelError) => {
          if (state === 'closed') return;
          if (status === 'SUBSCRIBED' && state === 'connecting') {
            state = 'ready';
            resume(Effect.void);
          } else if (
            status === 'CHANNEL_ERROR' ||
            status === 'TIMED_OUT' ||
            status === 'CLOSED'
          ) {
            const failure = new ChannelTypingUnavailableError({
              cause:
                channelError ??
                new Error(`Realtime channel changed to ${status}.`),
            });
            const wasReady = state === 'ready';
            state = 'closed';
            if (wasReady) PubSub.publishUnsafe(events, Result.fail(failure));
            else resume(Effect.fail(failure));
          }
        });
    });

    return {
      events: Stream.fromPubSub(events).pipe(
        Stream.mapEffect((event) =>
          Result.match(event, {
            onFailure: Effect.fail,
            onSuccess: Effect.succeed,
          })
        )
      ),
      setTyping: (isTyping) =>
        Effect.tryPromise({
          try: () =>
            realtimeChannel.send({
              type: 'broadcast',
              event: 'typing',
              payload: { channelId, profileId, isTyping },
            }),
          catch: (cause) => new ChannelTypingUnavailableError({ cause }),
        }).pipe(
          Effect.flatMap((status) =>
            status === 'ok'
              ? Effect.void
              : Effect.fail(
                  new ChannelTypingUnavailableError({
                    cause: new Error(`Typing broadcast returned ${status}.`),
                  })
                )
          )
        ),
    };
  });
