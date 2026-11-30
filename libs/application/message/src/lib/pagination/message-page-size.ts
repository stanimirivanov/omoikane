import { Schema } from 'effect';

/**
 * Supported number of messages requested in one repository page.
 */
export const MessagePageSizeSchema = Schema.Number.pipe(
  Schema.check(Schema.isInt()),
  Schema.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
  Schema.brand('MessagePageSize')
);

export type MessagePageSize = typeof MessagePageSizeSchema.Type;
