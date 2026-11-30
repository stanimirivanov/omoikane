import { Schema } from 'effect';
import { ProfileIdSchema } from './profile-id';
import { AvatarUrlSchema } from './avatar-url';

const OptionalUsernameSchema = Schema.NullOr(
  Schema.Trimmed.check(Schema.isNonEmpty())
);
const OptionalAvatarUrlSchema = Schema.NullOr(AvatarUrlSchema);

/**
 * Current profile projection displayed at authenticated application entry.
 */
export const ProfileSchema = Schema.Struct({
  id: ProfileIdSchema,
  username: OptionalUsernameSchema,
  displayName: Schema.Trimmed.check(Schema.isNonEmpty()),
  avatarUrl: OptionalAvatarUrlSchema,
  status: Schema.Literals(['active', 'deactivated', 'banned']),
});

export type Profile = typeof ProfileSchema.Type;
