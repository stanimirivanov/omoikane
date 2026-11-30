import { Schema } from 'effect';
import { AnalysisTimestampSchema } from './analysis-timestamp';
import { ChannelIdSchema } from '@omoikane/domain/channel';
import { ProfileIdSchema } from '@omoikane/domain/profile';
import { WorkspaceIdSchema } from '@omoikane/domain/workspace';
import { AnalysisResultSchema } from './analysis-result';
import { AnalysisTimeRangeSchema } from './analysis-time-range';
import { AnalysisRunIdSchema } from './analysis-run-id';

export const AnalysisRunStatusSchema = Schema.Literals([
  'created',
  'queued',
  'running',
  'succeeded',
  'failed',
]);

export const AnalysisRunFailureCategorySchema = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^[a-z0-9._-]{1,64}$/u))
);

/**
 * Immutable acceptance identity enriched with its latest lifecycle fact.
 *
 * `channelId` and `timeRange` are nullable only for historical runs accepted
 * before those scopes were introduced. Every new start command requires both.
 */
export const AnalysisRunSchema = Schema.Struct({
  id: AnalysisRunIdSchema,
  workspaceId: WorkspaceIdSchema,
  channelId: Schema.NullOr(ChannelIdSchema),
  timeRange: Schema.NullOr(AnalysisTimeRangeSchema),
  requestedBy: ProfileIdSchema,
  status: AnalysisRunStatusSchema,
  failureCategory: Schema.NullOr(AnalysisRunFailureCategorySchema),
  result: Schema.NullOr(AnalysisResultSchema),
  createdAt: AnalysisTimestampSchema,
}).pipe(
  Schema.check(
    Schema.makeFilter(
      (run) =>
        run.status === 'failed'
          ? run.failureCategory !== null
          : run.failureCategory === null,
      {
        message: 'Only a failed Analysis Run may expose a failure category.',
      }
    )
  ),
  Schema.check(
    Schema.makeFilter(
      (run) =>
        run.status === 'succeeded'
          ? run.result !== null && run.result.analysisRunId === run.id
          : run.result === null,
      {
        message:
          'Exactly succeeded Analysis Runs must carry their immutable result.',
      }
    )
  )
);

export type AnalysisRun = typeof AnalysisRunSchema.Type;
export type AnalysisRunStatus = typeof AnalysisRunStatusSchema.Type;
