import { Result, Schema } from 'effect';
import {
  type MessageChangeNotification,
  InvalidMessageDataError,
} from '@omoikane/application/message';
import { ChannelIdSchema, type ChannelId } from '@omoikane/domain/channel';
import { MessageIdSchema } from '@omoikane/domain/message';

const MessageHeadChangePayloadSchema = Schema.Struct({
  eventType: Schema.Literals(['INSERT', 'UPDATE']),
  new: Schema.Struct({
    message_id: MessageIdSchema,
    channel_id: ChannelIdSchema,
  }),
});

/**
 * Validates the identity-bearing portion of a Supabase message-head event.
 *
 * The requested channel is checked again even though the provider subscription
 * is filtered, preventing malformed or misrouted external payloads from
 * crossing the infrastructure boundary.
 */
export const mapMessageHeadChange = (
  payload: unknown,
  expectedChannelId: ChannelId
): Result.Result<MessageChangeNotification, InvalidMessageDataError> =>
  Schema.decodeUnknownResult(MessageHeadChangePayloadSchema)(payload).pipe(
    Result.mapError(
      (cause) =>
        new InvalidMessageDataError({
          cause,
        })
    ),
    Result.flatMap((change) =>
      change.new.channel_id === expectedChannelId
        ? Result.succeed({
            kind: change.eventType === 'INSERT' ? 'created' : 'updated',
            messageId: change.new.message_id,
          })
        : Result.fail(
            new InvalidMessageDataError({
              cause: new Error(
                'Realtime message event belongs to a different channel.'
              ),
            })
          )
    )
  );
