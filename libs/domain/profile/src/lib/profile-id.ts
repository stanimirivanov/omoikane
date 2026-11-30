import { Schema } from 'effect';

/**
 * Stable application-profile identity backed by the authentication user UUID.
 */
export const ProfileIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand('ProfileId')
);

export type ProfileId = typeof ProfileIdSchema.Type;
