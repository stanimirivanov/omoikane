import { Schema } from 'effect';

/** Supported number of revisions requested in one repository page. */
export const MessageRevisionPageSizeSchema = Schema.Number.pipe(
  Schema.check(Schema.isInt()),
  Schema.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
  Schema.brand('MessageRevisionPageSize')
);

export type MessageRevisionPageSize = typeof MessageRevisionPageSizeSchema.Type;
