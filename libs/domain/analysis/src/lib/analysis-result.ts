import { Schema } from 'effect';
import { AnalysisTimestampSchema } from './analysis-timestamp';
import { ProfileIdSchema } from '@omoikane/domain/profile';
import { AnalysisRunIdSchema } from './analysis-run-id';
import { AnalysisResultSourceSchema } from './analysis-result-source';
import { DecisionCandidateSchema } from './decision-candidate';

// prettier-ignore
export const AnalysisResultIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand('AnalysisResultId')
);

export const AnalysisDecisionCandidateIdSchema = Schema.String.check(
  Schema.isUUID()
).pipe(Schema.brand('AnalysisDecisionCandidateId'));

// prettier-ignore
export const AnalysisDecisionReviewIdSchema = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand('AnalysisDecisionReviewId')
);

export const AnalysisDecisionReviewActionSchema = Schema.Literals([
  'confirm',
  'reject',
]);

export const AnalysisDecisionReviewSchema = Schema.Struct({
  id: AnalysisDecisionReviewIdSchema,
  candidateId: AnalysisDecisionCandidateIdSchema,
  reviewerId: ProfileIdSchema,
  action: AnalysisDecisionReviewActionSchema,
  reason: Schema.NullOr(
    Schema.String.pipe(
      Schema.check(Schema.isNonEmpty()),
      Schema.check(Schema.isMaxLength(500)),
      Schema.check(Schema.isPattern(/^[^\r\n]+$/u))
    )
  ),
  occurredAt: AnalysisTimestampSchema,
});

export const AnalysisFindingSchema = Schema.Struct({
  kind: Schema.Literal('workspace-message-inventory'),
  status: Schema.Literal('proposed'),
  title: Schema.String.pipe(
    Schema.check(Schema.isNonEmpty()),
    Schema.check(Schema.isMaxLength(120))
  ),
  summary: Schema.String.pipe(
    Schema.check(Schema.isNonEmpty()),
    Schema.check(Schema.isMaxLength(500))
  ),
  confidence: Schema.Number.pipe(
    Schema.check(Schema.isBetween({ minimum: 0, maximum: 1 }))
  ),
});

const resultSourceInvariant = <
  A extends {
    readonly sourceCount: number;
    readonly sourceTruncated: boolean;
    readonly sources: ReadonlyArray<{ readonly messageRevisionId: string }>;
  },
>(
  result: A
): boolean =>
  result.sourceCount === result.sources.length &&
  (!result.sourceTruncated || result.sourceCount === 100) &&
  new Set(result.sources.map((source) => source.messageRevisionId)).size ===
    result.sources.length;

/** Immutable output of the bounded deterministic workspace inventory. */
export const WorkspaceMessageInventoryResultSchema = Schema.Struct({
  id: AnalysisResultIdSchema,
  analysisRunId: AnalysisRunIdSchema,
  kind: Schema.Literal('workspace-message-inventory'),
  processorVersion: Schema.String.pipe(
    Schema.check(Schema.isNonEmpty()),
    Schema.check(Schema.isMaxLength(128))
  ),
  providerKind: Schema.Literal('deterministic'),
  model: Schema.Null,
  evaluationVersion: Schema.Literal('workspace-message-inventory.v1'),
  sourceCount: Schema.Number.pipe(
    Schema.check(Schema.isInt()),
    Schema.check(Schema.isGreaterThanOrEqualTo(0))
  ),
  sourceTruncated: Schema.Boolean,
  sources: Schema.Array(AnalysisResultSourceSchema),
  finding: AnalysisFindingSchema,
  createdAt: AnalysisTimestampSchema,
}).pipe(
  Schema.check(
    Schema.makeFilter(resultSourceInvariant, {
      message: 'Analysis result source metadata is inconsistent.',
    })
  )
);

export const AnalysisDecisionCandidateSchema = Schema.Struct({
  id: AnalysisDecisionCandidateIdSchema,
  status: Schema.Literals(['proposed', 'confirmed', 'rejected']),
  review: Schema.NullOr(AnalysisDecisionReviewSchema),
  ...DecisionCandidateSchema.fields,
}).pipe(
  Schema.check(
    Schema.makeFilter(
      (candidate) =>
        (candidate.status === 'proposed' && candidate.review === null) ||
        (candidate.status === 'confirmed' &&
          candidate.review?.action === 'confirm' &&
          candidate.review.candidateId === candidate.id) ||
        (candidate.status === 'rejected' &&
          candidate.review?.action === 'reject' &&
          candidate.review.candidateId === candidate.id),
      { message: 'Decision candidate review state is inconsistent.' }
    )
  )
);

/** Authorized projection over immutable model output and its human review fact. */
export const DecisionForensicsResultSchema = Schema.Struct({
  id: AnalysisResultIdSchema,
  analysisRunId: AnalysisRunIdSchema,
  kind: Schema.Literal('decision-forensics'),
  processorVersion: Schema.Literal('analysis.decision-forensics.v1'),
  providerKind: Schema.Literal('ollama'),
  model: Schema.String.pipe(
    Schema.check(Schema.isNonEmpty()),
    Schema.check(Schema.isMaxLength(128))
  ),
  resultSchemaVersion: Schema.Literal('decision-forensics.result.v1'),
  promptVersion: Schema.Literal('decision-forensics.extract.v1'),
  promptDigest: Schema.String.pipe(
    Schema.check(Schema.isPattern(/^[0-9a-f]{64}$/u))
  ),
  evaluationVersion: Schema.Literal('decision-forensics.evaluation.v1'),
  generationPolicy: Schema.Struct({
    temperature: Schema.Literal(0),
    maxOutputTokens: Schema.Literal(8192),
    tools: Schema.Literal(false),
    repairAttempts: Schema.Literal(0),
  }),
  usage: Schema.Struct({
    inputUnits: Schema.NullOr(
      Schema.Number.pipe(
        Schema.check(Schema.isInt()),
        Schema.check(Schema.isGreaterThanOrEqualTo(0))
      )
    ),
    outputUnits: Schema.NullOr(
      Schema.Number.pipe(
        Schema.check(Schema.isInt()),
        Schema.check(Schema.isGreaterThanOrEqualTo(0))
      )
    ),
  }),
  sourceCount: Schema.Number.pipe(
    Schema.check(Schema.isInt()),
    Schema.check(Schema.isBetween({ minimum: 0, maximum: 100 }))
  ),
  sourceTruncated: Schema.Boolean,
  sources: Schema.Array(AnalysisResultSourceSchema).pipe(
    Schema.check(Schema.isMaxLength(100))
  ),
  summary: Schema.String.pipe(
    Schema.check(Schema.isNonEmpty()),
    Schema.check(Schema.isMaxLength(500))
  ),
  candidates: Schema.Array(AnalysisDecisionCandidateSchema).pipe(
    Schema.check(Schema.isMaxLength(20))
  ),
  createdAt: AnalysisTimestampSchema,
}).pipe(
  Schema.check(
    Schema.makeFilter(resultSourceInvariant, {
      message: 'Decision result source metadata is inconsistent.',
    })
  )
);

export const AnalysisResultSchema = Schema.Union([
  WorkspaceMessageInventoryResultSchema,
  DecisionForensicsResultSchema,
]);

export type AnalysisResultId = typeof AnalysisResultIdSchema.Type;
export type AnalysisDecisionCandidateId =
  typeof AnalysisDecisionCandidateIdSchema.Type;
export type AnalysisDecisionReviewId =
  typeof AnalysisDecisionReviewIdSchema.Type;
export type AnalysisDecisionReviewAction =
  typeof AnalysisDecisionReviewActionSchema.Type;
export type AnalysisDecisionReview = typeof AnalysisDecisionReviewSchema.Type;
export type AnalysisFinding = typeof AnalysisFindingSchema.Type;
export type AnalysisDecisionCandidate =
  typeof AnalysisDecisionCandidateSchema.Type;
export type WorkspaceMessageInventoryResult =
  typeof WorkspaceMessageInventoryResultSchema.Type;
export type DecisionForensicsResult = typeof DecisionForensicsResultSchema.Type;
export type AnalysisResult = typeof AnalysisResultSchema.Type;
