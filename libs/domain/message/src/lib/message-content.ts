import { Schema } from 'effect';

export const MESSAGE_CONTENT_MAX_LENGTH = 4_000;

export const MessageContentSchema = Schema.Trim.pipe(
  Schema.check(Schema.isTrimmed()),
  Schema.check(
    Schema.isMinLength(1, {
      message: 'A message cannot be empty',
    })
  ),
  Schema.check(
    Schema.isMaxLength(MESSAGE_CONTENT_MAX_LENGTH, {
      message: `A message cannot exceed ${MESSAGE_CONTENT_MAX_LENGTH} characters`,
    })
  ),
  Schema.brand('MessageContent')
);

export type MessageContent = typeof MessageContentSchema.Type;
