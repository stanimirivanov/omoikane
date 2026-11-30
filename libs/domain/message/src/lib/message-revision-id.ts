import { Schema } from 'effect';

// prettier-ignore
export const MessageRevisionIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand('MessageRevisionId'),
);

export type MessageRevisionId = typeof MessageRevisionIdSchema.Type;
