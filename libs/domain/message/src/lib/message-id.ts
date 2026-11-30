import { Schema } from 'effect';

// prettier-ignore
export const MessageIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand('MessageId'),
);

export type MessageId = typeof MessageIdSchema.Type;
