import { Effect, Fiber, Schema, Stream } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import { ChannelIdSchema } from '@omoikane/domain/channel';
import type { SupabaseChannelClient } from '../supabase-channel-client';
import { makeChannelTypingConnection } from './make-channel-typing-connection';

const channelId = Schema.decodeUnknownSync(ChannelIdSchema)(
  '00000000-0000-4000-8000-000000000001'
);
const profileId = '10000000-0000-4000-8000-000000000001';

const makeClientStub = () => {
  let broadcast: ((payload: unknown) => void) | undefined;
  let status: ((value: string, error?: Error) => void) | undefined;
  const realtimeChannel = {
    on: vi.fn((_type, _filter, callback) => {
      broadcast = callback;
      return realtimeChannel;
    }),
    subscribe: vi.fn((callback) => {
      status = callback;
      return realtimeChannel;
    }),
    send: vi.fn().mockResolvedValue('ok'),
  };
  const channel = vi.fn(() => realtimeChannel);
  const removeChannel = vi.fn().mockResolvedValue('ok');
  const client = {
    auth: {
      getUser: vi
        .fn()
        .mockResolvedValue({ data: { user: { id: profileId } }, error: null }),
    },
    channel,
    removeChannel,
  } as unknown as SupabaseChannelClient;
  return {
    client,
    channel,
    realtimeChannel,
    removeChannel,
    status: (value: string) => status?.(value),
    emit: (payload: unknown) => broadcast?.(payload),
  };
};

describe('makeChannelTypingConnection', () => {
  it('releases a pending subscription without waiting for another status', async () => {
    const stub = makeClientStub();
    const fiber = Effect.runFork(
      Effect.scoped(makeChannelTypingConnection(stub.client, channelId))
    );
    await vi.waitFor(() =>
      expect(stub.realtimeChannel.subscribe).toHaveBeenCalledOnce()
    );
    await Effect.runPromise(Fiber.interrupt(fiber));
    stub.status('SUBSCRIBED');
    stub.status('CLOSED');
    expect(stub.removeChannel).toHaveBeenCalledExactlyOnceWith(
      stub.realtimeChannel
    );
  });

  it('settles once on an early failure even when removal rejects', async () => {
    const stub = makeClientStub();
    stub.removeChannel.mockRejectedValueOnce(new Error('removal failed'));
    const result = Effect.runPromise(
      Effect.scoped(makeChannelTypingConnection(stub.client, channelId)).pipe(
        Effect.flip
      )
    );
    await vi.waitFor(() =>
      expect(stub.realtimeChannel.subscribe).toHaveBeenCalledOnce()
    );
    stub.status('CHANNEL_ERROR');
    stub.status('CLOSED');
    stub.status('SUBSCRIBED');
    expect((await result)._tag).toBe('ChannelTypingUnavailableError');
    expect(stub.removeChannel).toHaveBeenCalledExactlyOnceWith(
      stub.realtimeChannel
    );
  });

  it('publishes and observes on one scoped private channel', async () => {
    const stub = makeClientStub();
    const result = Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const connection = yield* makeChannelTypingConnection(
            stub.client,
            channelId
          );
          yield* connection.setTyping(true);
          return yield* connection.events.pipe(
            Stream.take(1),
            Stream.runCollect
          );
        })
      )
    );

    await vi.waitFor(() => expect(stub.channel).toHaveBeenCalledOnce());
    stub.status('SUBSCRIBED');
    await vi.waitFor(() =>
      expect(stub.realtimeChannel.send).toHaveBeenCalledOnce()
    );
    stub.emit({ payload: { channelId, profileId, isTyping: true } });

    expect(await result).toMatchObject([{ isTyping: true }]);
    expect(stub.realtimeChannel.send).toHaveBeenCalledWith({
      type: 'broadcast',
      event: 'typing',
      payload: { channelId, profileId, isTyping: true },
    });
    expect(stub.removeChannel).toHaveBeenCalledExactlyOnceWith(
      stub.realtimeChannel
    );
  });
});
