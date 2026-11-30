import { Schema } from 'effect';
import { ProfileIdSchema } from '@omoikane/domain/profile';
import { AnalysisResultSourceSchema } from './analysis-result-source';

const text = (length: number) =>
  Schema.String.pipe(
    Schema.check(Schema.isMaxLength(length)),
    Schema.check(Schema.makeFilter((value) => value.trim().length > 0))
  );
const evidence = Schema.Array(AnalysisResultSourceSchema).pipe(
  Schema.check(Schema.isMinLength(1)),
  Schema.check(Schema.isMaxLength(100)),
  Schema.check(
    Schema.makeFilter(
      (items) =>
        new Set(items.map((item) => item.messageId)).size === items.length
    )
  )
);
export const DecisionAssertionSchema = Schema.Struct({
  text: text(500),
  evidence,
});

export const DecisionParticipantSchema = Schema.Struct({
  profileId: ProfileIdSchema,
  role: Schema.Literals(['proposer', 'decision-maker', 'contributor']),
  evidence,
});

/** Proposed interpretation of conversation evidence; identity and review belong to persistence. */
export const DecisionCandidateSchema = Schema.Struct({
  title: text(120),
  summary: text(1000),
  disposition: Schema.Literals(['made', 'deferred', 'changed', 'rejected']),
  claims: Schema.Array(DecisionAssertionSchema).pipe(
    Schema.check(Schema.isMinLength(1)),
    Schema.check(Schema.isMaxLength(20))
  ),
  assumptions: Schema.Array(DecisionAssertionSchema).pipe(
    Schema.check(Schema.isMaxLength(20))
  ),
  participants: Schema.Array(DecisionParticipantSchema).pipe(
    Schema.check(Schema.isMaxLength(100)),
    Schema.check(
      Schema.makeFilter(
        (items) =>
          new Set(items.map((item) => `${item.profileId}/${item.role}`))
            .size === items.length
      )
    )
  ),
  confidence: Schema.Number.pipe(
    Schema.check(Schema.isFinite()),
    Schema.check(Schema.isBetween({ minimum: 0, maximum: 1 }))
  ),
});

export type DecisionCandidate = typeof DecisionCandidateSchema.Type;
