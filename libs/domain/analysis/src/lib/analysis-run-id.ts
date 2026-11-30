import { Schema } from 'effect';

/** Runtime-validated UUID carrying Analysis Run identity semantics. */
// prettier-ignore
export const AnalysisRunIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand('AnalysisRunId')
);

export type AnalysisRunId = typeof AnalysisRunIdSchema.Type;
