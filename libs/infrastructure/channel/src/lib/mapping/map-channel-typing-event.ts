import { Result, Schema } from 'effect';
import {
  ChannelTypingUnavailableError,
  type ChannelTypingEvent,
} from '@omoikane/application/channel';
import { ChannelIdSchema, type ChannelId } from '@omoikane/domain/channel';
import { ProfileIdSchema } from '@omoikane/domain/profile';

const ChannelTypingBroadcastSchema = Schema.Struct({
  payload: Schema.Struct({
    channelId: ChannelIdSchema,
    profileId: ProfileIdSchema,
    isTyping: Schema.Boolean,
  }),
});

/** Validates one external typing event and its selected-channel scope. */
export const mapChannelTypingEvent = (
  payload: unknown,
  expectedChannelId: ChannelId
): Result.Result<ChannelTypingEvent, ChannelTypingUnavailableError> =>
  Schema.decodeUnknownResult(ChannelTypingBroadcastSchema)(payload).pipe(
    Result.mapError((cause) => new ChannelTypingUnavailableError({ cause })),
    Result.flatMap((event) =>
      event.payload.channelId === expectedChannelId
        ? Result.succeed({
            profileId: event.payload.profileId,
            isTyping: event.payload.isTyping,
          })
        : Result.fail(
            new ChannelTypingUnavailableError({
              cause: new Error('Typing event belongs to another channel.'),
            })
          )
    )
  );
