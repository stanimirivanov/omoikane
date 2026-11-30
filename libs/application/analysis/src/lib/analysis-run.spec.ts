import { Effect, Layer, Option, Schema } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import {
  AnalysisDecisionReviewSchema,
  type AnalysisRun,
} from '@omoikane/domain/analysis';
import {
  AnalysisRunRepositoryTag,
  type AnalysisRunRepository,
} from './analysis-run-repository';
import type {
  AnalysisJob,
  AnalysisJobExecution,
  AnalysisRunOutboxClaim,
} from './analysis-job';
import { AnalysisJobSourceSchema } from './analysis-job';
import {
  acquireNextAnalysisJob,
  completeAnalysisJobFailure,
  completeAnalysisJobSuccess,
  DECISION_FORENSICS_PROCESSOR_VERSION,
  WORKSPACE_MESSAGE_INVENTORY_PROCESSOR_VERSION,
  processAnalysisJob,
  processDecisionForensicsJob,
} from './analysis-job-execution';
import { getAnalysisRun } from './get-analysis-run';
import { reviewAnalysisDecisionCandidate } from './review-analysis-decision-candidate';
import { startAnalysisRun } from './start-analysis-run';
import { dispatchNextAnalysisRun } from './dispatch-next-analysis-run';
import { prepareAnalysisJobExtraction } from './prepare-analysis-job-extraction';
import { AnalysisJobExecutionSchema } from './analysis-job';
import { AnalysisSourceAccessRevokedError } from './analysis-run-error';
import {
  decisionExecutionConfiguration,
  pinAnalysisJobExecutionManifest,
} from './analysis-execution-manifest';
import { buildDecisionExtractionRequest } from './extract-decisions';
import {
  DecisionExtractionUnavailableError,
  DecisionExtractionInputSchema,
  DecisionExtractorTag,
  type DecisionExtractor,
} from './decision-extraction';

const run = {
  id: '30000000-0000-4000-8000-000000000001',
  workspaceId: '20000000-0000-4000-8000-000000000001',
  channelId: '40000000-0000-4000-8000-000000000001',
  timeRange: {
    start: new Date('2026-07-01T00:00:00.000Z'),
    end: new Date('2026-07-08T00:00:00.000Z'),
  },
  requestedBy: '10000000-0000-4000-8000-000000000001',
  status: 'created',
  failureCategory: null,
  result: null,
  createdAt: new Date('2026-08-09T12:00:00.000Z'),
} as AnalysisRun;

const traceContext = {
  traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
  tracestate: 'omoikane=test',
};
const timeRangeInput = {
  start: '2026-07-01T00:00:00.000Z',
  end: '2026-07-08T00:00:00.000Z',
};

const layer = (repository: AnalysisRunRepository) =>
  Layer.succeed(AnalysisRunRepositoryTag, repository);

const repository = (
  overrides: Partial<AnalysisRunRepository>
): AnalysisRunRepository => ({
  start: () => Effect.die('unexpected start'),
  get: () => Effect.die('unexpected get'),
  reviewDecisionCandidate: () => Effect.die('unexpected review'),
  claimNextOutboxEvent: () => Effect.die('unexpected outbox claim'),
  dispatchOutboxEvent: () => Effect.die('unexpected outbox dispatch'),
  checkWorkerReady: () => Effect.die('unexpected worker readiness'),
  acquireNextJob: () => Effect.die('unexpected job acquisition'),
  loadJobSources: () => Effect.die('unexpected source load'),
  loadJobExtractionInput: () => Effect.die('unexpected content load'),
  pinJobExecutionManifest: () => Effect.die('unexpected manifest pin'),
  completeJobSuccess: () => Effect.die('unexpected job completion'),
  completeJobFailure: () => Effect.die('unexpected failed job completion'),
  ...overrides,
});

describe('Analysis Run use cases', () => {
  describe('execution manifest pinning', () => {
    const provider = { providerKind: 'deterministic', model: 'conformance.v1' };
    const manifestExecution = () =>
      Schema.decodeUnknownSync(AnalysisJobExecutionSchema)({
        jobId: '60000000-0000-4000-8000-000000000001',
        attemptId: '70000000-0000-4000-8000-000000000001',
        leaseToken: '80000000-0000-4000-8000-000000000001',
        analysisRunId: run.id,
        workspaceId: run.workspaceId,
        kind: 'analysis.execute',
        version: 1,
        attemptNumber: 1,
        leaseExpiresAt: new Date('2026-09-08T12:00:00Z'),
        processorVersion: 'analysis.decision-forensics.v1',
        traceContext,
      });
    it('pins complete metadata consistent with the rendered extraction request', async () => {
      const execution = manifestExecution();
      const configuration = decisionExecutionConfiguration(provider);
      const manifest = { analysisRunId: run.id, configuration };
      const pinJobExecutionManifest = vi.fn(() => Effect.succeed(manifest));
      expect(
        await Effect.runPromise(
          pinAnalysisJobExecutionManifest(execution, provider).pipe(
            Effect.provide(layer(repository({ pinJobExecutionManifest })))
          )
        )
      ).toEqual(manifest);
      expect(pinJobExecutionManifest).toHaveBeenCalledExactlyOnceWith({
        execution,
        configuration,
      });
      const request = buildDecisionExtractionRequest({
        analysisRunId: run.id,
        sources: [],
        sourceTruncated: false,
      });
      expect(configuration.generationPolicy).toEqual(request.generationPolicy);
      expect(configuration.promptDigest).toBe(request.prompt.digest);
      expect(configuration.promptVersion).toBe(request.prompt.version);
      expect(configuration.resultSchemaVersion).toBe(request.schemaVersion);
    });
    it.each([
      'providerKind',
      'model',
      'processorVersion',
      'resultSchemaVersion',
      'promptVersion',
      'evaluationVersion',
      'promptDigest',
    ] as const)(
      'rejects unsupported pinned %s without replacing it',
      async (field) => {
        const configuration = {
          ...decisionExecutionConfiguration(provider),
          [field]: field === 'promptDigest' ? '0'.repeat(64) : 'other.v2',
        };
        const pinJobExecutionManifest = vi.fn(() =>
          Effect.succeed({ analysisRunId: run.id, configuration })
        );
        expect(
          await Effect.runPromise(
            pinAnalysisJobExecutionManifest(manifestExecution(), provider).pipe(
              Effect.provide(layer(repository({ pinJobExecutionManifest }))),
              Effect.flip
            )
          )
        ).toMatchObject({
          _tag: 'UnsupportedDecisionExtractionConfigurationError',
        });
        expect(pinJobExecutionManifest).toHaveBeenCalledTimes(1);
      }
    );
    it('rejects invalid provider labels and mismatched processors before repository access', async () => {
      const pinJobExecutionManifest = vi.fn(() => Effect.die('must not pin'));
      for (const [execution, selected] of [
        [manifestExecution(), { ...provider, model: '  ' }],
        [
          {
            ...manifestExecution(),
            processorVersion: WORKSPACE_MESSAGE_INVENTORY_PROCESSOR_VERSION,
          },
          provider,
        ],
      ] as const) {
        expect(
          await Effect.runPromise(
            pinAnalysisJobExecutionManifest(execution, selected).pipe(
              Effect.provide(layer(repository({ pinJobExecutionManifest }))),
              Effect.flip
            )
          )
        ).toMatchObject({
          _tag: 'UnsupportedDecisionExtractionConfigurationError',
        });
      }
      expect(pinJobExecutionManifest).not.toHaveBeenCalled();
    });
    it('preserves typed lease/access repository failures', async () => {
      const error = new AnalysisSourceAccessRevokedError();
      expect(
        await Effect.runPromise(
          pinAnalysisJobExecutionManifest(manifestExecution(), provider).pipe(
            Effect.provide(
              layer(
                repository({
                  pinJobExecutionManifest: () => Effect.fail(error),
                })
              )
            ),
            Effect.flip
          )
        )
      ).toEqual(error);
    });
  });
  it('prepares lease-owned extraction content and propagates access revocation', async () => {
    const execution = Schema.decodeUnknownSync(AnalysisJobExecutionSchema)({
      jobId: '60000000-0000-4000-8000-000000000001',
      attemptId: '70000000-0000-4000-8000-000000000001',
      leaseToken: '80000000-0000-4000-8000-000000000001',
      analysisRunId: run.id,
      workspaceId: run.workspaceId,
      kind: 'analysis.execute',
      version: 1,
      attemptNumber: 1,
      leaseExpiresAt: new Date('2026-09-08T12:00:00Z'),
      processorVersion: WORKSPACE_MESSAGE_INVENTORY_PROCESSOR_VERSION,
      traceContext,
    });
    const input = {
      analysisRunId: run.id,
      sourceTruncated: false,
      sources: [],
    };
    const loadJobExtractionInput = vi.fn(() => Effect.succeed(input));
    expect(
      await Effect.runPromise(
        prepareAnalysisJobExtraction(execution).pipe(
          Effect.provide(layer(repository({ loadJobExtractionInput })))
        )
      )
    ).toEqual(input);
    expect(loadJobExtractionInput).toHaveBeenCalledExactlyOnceWith({
      execution,
    });
    const error = new AnalysisSourceAccessRevokedError();
    expect(
      await Effect.runPromise(
        prepareAnalysisJobExtraction(execution).pipe(
          Effect.provide(
            layer(
              repository({ loadJobExtractionInput: () => Effect.fail(error) })
            )
          ),
          Effect.flip
        )
      )
    ).toEqual(error);
  });

  describe('Decision Forensics processing', () => {
    const provider = { providerKind: 'ollama' as const, model: 'qwen3:8b' };
    const execution = Schema.decodeUnknownSync(AnalysisJobExecutionSchema)({
      jobId: '60000000-0000-4000-8000-000000000001',
      attemptId: '70000000-0000-4000-8000-000000000001',
      leaseToken: '80000000-0000-4000-8000-000000000001',
      analysisRunId: run.id,
      workspaceId: run.workspaceId,
      kind: 'analysis.execute',
      version: 1,
      attemptNumber: 1,
      leaseExpiresAt: new Date('2026-09-08T12:00:00Z'),
      processorVersion: DECISION_FORENSICS_PROCESSOR_VERSION,
      traceContext,
    });
    const extractionInput = Schema.decodeUnknownSync(
      DecisionExtractionInputSchema
    )({
      analysisRunId: run.id,
      sourceTruncated: false,
      sources: [
        {
          messageId: '90000000-0000-4000-8000-000000000001',
          messageRevisionId: '91000000-0000-4000-8000-000000000001',
          authorUserId: run.requestedBy,
          content: 'We decided to release Friday.',
        },
      ],
    });
    const source = extractionInput.sources.at(0);
    if (!source) {
      throw new Error(
        'Expected one decoded Decision Forensics source fixture.'
      );
    }
    const evidence = {
      messageId: source.messageId,
      messageRevisionId: source.messageRevisionId,
    };

    const processingLayer = (
      testRepository: AnalysisRunRepository,
      extract: DecisionExtractor['extract']
    ) =>
      Layer.merge(
        layer(testRepository),
        Layer.succeed(DecisionExtractorTag, { extract })
      );

    it('pins before loading content and builds a complete fingerprinted receipt', async () => {
      const manifest = {
        analysisRunId: run.id,
        configuration: decisionExecutionConfiguration(provider),
      };
      const pinJobExecutionManifest = vi.fn(() => Effect.succeed(manifest));
      const loadJobExtractionInput = vi.fn(() =>
        Effect.succeed({
          analysisRunId: run.id,
          sourceTruncated: false,
          sources: [source],
        })
      );
      const extract = vi.fn(() =>
        Effect.succeed({
          output: {
            schemaVersion: 'decision-forensics.result.v1' as const,
            candidates: [
              {
                title: 'Release timing',
                summary: 'The release will happen Friday.',
                disposition: 'made' as const,
                claims: [
                  {
                    text: 'Release on Friday.',
                    evidence: [evidence],
                  },
                ],
                assumptions: [],
                participants: [
                  {
                    profileId: run.requestedBy,
                    role: 'decision-maker' as const,
                    evidence: [evidence],
                  },
                ],
                confidence: 0.9,
              },
            ],
          },
          providerKind: 'ollama',
          model: provider.model,
          usage: { inputUnits: 42, outputUnits: 17 },
        })
      );
      const fingerprint = vi.fn(() => 'a'.repeat(64));
      const testRepository = repository({
        pinJobExecutionManifest,
        loadJobExtractionInput,
      });

      const receipt = await Effect.runPromise(
        processDecisionForensicsJob({
          execution,
          provider,
          fingerprint,
        }).pipe(Effect.provide(processingLayer(testRepository, extract)))
      );

      expect(receipt).toMatchObject({
        processorVersion: DECISION_FORENSICS_PROCESSOR_VERSION,
        resultFingerprint: 'a'.repeat(64),
        result: {
          kind: 'decision-forensics',
          model: provider.model,
          sourceCount: 1,
          usage: { inputUnits: 42, outputUnits: 17 },
          candidates: [{ title: 'Release timing' }],
        },
      });
      expect(pinJobExecutionManifest.mock.invocationCallOrder[0]).toBeLessThan(
        loadJobExtractionInput.mock.invocationCallOrder[0] ?? 0
      );
      expect(loadJobExtractionInput.mock.invocationCallOrder[0]).toBeLessThan(
        extract.mock.invocationCallOrder[0] ?? 0
      );
      expect(fingerprint).toHaveBeenCalledWith(JSON.stringify(receipt.result));
    });

    it('classifies provider availability as retryable without leaking details', async () => {
      const configuration = decisionExecutionConfiguration(provider);
      const testRepository = repository({
        pinJobExecutionManifest: () =>
          Effect.succeed({ analysisRunId: run.id, configuration }),
        loadJobExtractionInput: () =>
          Effect.succeed({
            analysisRunId: run.id,
            sourceTruncated: false,
            sources: [source],
          }),
      });
      const extract = vi.fn(() =>
        Effect.fail(
          new DecisionExtractionUnavailableError({ reason: 'timeout' })
        )
      );

      await expect(
        Effect.runPromise(
          processDecisionForensicsJob({
            execution,
            provider,
            fingerprint: () => 'unused',
          }).pipe(
            Effect.provide(processingLayer(testRepository, extract)),
            Effect.flip
          )
        )
      ).resolves.toMatchObject({
        _tag: 'RetryableAnalysisProcessorError',
        category: 'provider.timeout',
      });
    });
  });
  it('starts a run with validated explicit identity and workspace scope', async () => {
    const start = vi.fn(() => Effect.succeed(run));
    const testRepository = repository({ start });

    await expect(
      Effect.runPromise(
        startAnalysisRun({
          identity: { userId: run.requestedBy },
          workspaceId: run.workspaceId,
          channelId: run.channelId,
          timeRange: timeRangeInput,
          traceContext,
        }).pipe(Effect.provide(layer(testRepository)))
      )
    ).resolves.toBe(run);
    expect(start).toHaveBeenCalledOnce();
    expect(start).toHaveBeenCalledWith({
      identity: { userId: run.requestedBy },
      workspaceId: run.workspaceId,
      channelId: run.channelId,
      timeRange: run.timeRange,
      traceContext,
    });
  });

  it('rejects malformed input before repository access', async () => {
    const start = vi.fn(() => Effect.succeed(run));
    const testRepository = repository({ start });
    const result = await Effect.runPromise(
      startAnalysisRun({
        identity: null,
        workspaceId: '',
        channelId: null,
        timeRange: null,
        traceContext: null,
      }).pipe(Effect.provide(layer(testRepository)), Effect.result)
    );

    expect(result).toMatchObject({
      _tag: 'Failure',
      failure: { _tag: 'InvalidAnalysisRunInputError' },
    });
    expect(start).not.toHaveBeenCalled();
  });

  it('rejects malformed trace correlation before repository access', async () => {
    const start = vi.fn(() => Effect.succeed(run));
    const testRepository = repository({ start });
    const result = await Effect.runPromise(
      startAnalysisRun({
        identity: { userId: run.requestedBy },
        workspaceId: run.workspaceId,
        channelId: run.channelId,
        timeRange: timeRangeInput,
        traceContext: {
          traceparent: 'not-a-traceparent',
          tracestate: null,
        },
      }).pipe(Effect.provide(layer(testRepository)), Effect.result)
    );

    expect(result).toMatchObject({
      _tag: 'Failure',
      failure: {
        _tag: 'InvalidAnalysisRunInputError',
        field: 'traceContext',
      },
    });
    expect(start).not.toHaveBeenCalled();
  });

  it('rejects a missing channel before repository access', async () => {
    const start = vi.fn(() => Effect.succeed(run));
    const result = await Effect.runPromise(
      startAnalysisRun({
        identity: { userId: run.requestedBy },
        workspaceId: run.workspaceId,
        timeRange: timeRangeInput,
        traceContext,
      }).pipe(Effect.provide(layer(repository({ start }))), Effect.result)
    );

    expect(result).toMatchObject({
      _tag: 'Failure',
      failure: { _tag: 'InvalidAnalysisRunInputError', field: 'channelId' },
    });
    expect(start).not.toHaveBeenCalled();
  });

  it.each([
    ['missing', undefined],
    ...[
      '2024-02-30T00:00:00Z',
      '2024-02-29',
      '2024-02-29T12:00:00',
      'February 29, 2024',
      '2024-02-29T23:59:60Z',
      '2024-02-29T12:00:00+03:00',
    ].map((start): [string, typeof timeRangeInput] => [
      start,
      { start, end: '2024-03-01T00:00:00Z' },
    ]),
    ['malformed', { start: 'invalid', end: '2026-07-08T00:00:00.000Z' }],
    [
      'reversed',
      { start: '2026-07-08T00:00:00.000Z', end: '2026-07-01T00:00:00.000Z' },
    ],
    [
      'oversized',
      { start: '2026-07-01T00:00:00.000Z', end: '2026-08-01T00:00:00.001Z' },
    ],
    [
      'future',
      { start: '2999-01-01T00:00:00.000Z', end: '2999-01-02T00:00:00.000Z' },
    ],
  ])(
    'rejects a %s time range before repository access',
    async (_kind, timeRange) => {
      const start = vi.fn(() => Effect.succeed(run));
      const result = await Effect.runPromise(
        startAnalysisRun({
          identity: { userId: run.requestedBy },
          workspaceId: run.workspaceId,
          channelId: run.channelId,
          timeRange,
          traceContext,
        }).pipe(Effect.provide(layer(repository({ start }))), Effect.result)
      );

      expect(result).toMatchObject({
        _tag: 'Failure',
        failure: { _tag: 'InvalidAnalysisRunInputError', field: 'timeRange' },
      });
      expect(start).not.toHaveBeenCalled();
    }
  );

  it('gets a run through the same explicit scope', async () => {
    const get = vi.fn(() => Effect.succeed(run));
    const testRepository = repository({ get });

    await Effect.runPromise(
      getAnalysisRun({
        identity: { userId: run.requestedBy },
        workspaceId: run.workspaceId,
        analysisRunId: run.id,
      }).pipe(Effect.provide(layer(testRepository)))
    );
    expect(get).toHaveBeenCalledOnce();
  });

  it('normalizes and appends a human candidate review through the repository', async () => {
    const review = Schema.decodeUnknownSync(AnalysisDecisionReviewSchema)({
      id: '94000000-0000-4000-8000-000000000001',
      candidateId: '93000000-0000-4000-8000-000000000001',
      reviewerId: run.requestedBy,
      action: 'confirm',
      reason: 'Confirmed in planning.',
      occurredAt: new Date('2026-09-08T13:00:00Z'),
    });
    const reviewDecisionCandidate = vi.fn(() => Effect.succeed(review));

    await expect(
      Effect.runPromise(
        reviewAnalysisDecisionCandidate({
          identity: { userId: run.requestedBy },
          workspaceId: run.workspaceId,
          analysisRunId: run.id,
          candidateId: review.candidateId,
          action: 'confirm',
          reason: '  Confirmed in planning.  ',
        }).pipe(Effect.provide(layer(repository({ reviewDecisionCandidate }))))
      )
    ).resolves.toEqual(review);
    expect(reviewDecisionCandidate).toHaveBeenCalledExactlyOnceWith({
      identity: { userId: run.requestedBy },
      workspaceId: run.workspaceId,
      analysisRunId: run.id,
      candidateId: review.candidateId,
      action: 'confirm',
      reason: 'Confirmed in planning.',
    });
  });

  it('rejects malformed candidate review input before repository access', async () => {
    const reviewDecisionCandidate = vi.fn();

    await expect(
      Effect.runPromise(
        reviewAnalysisDecisionCandidate({
          identity: { userId: run.requestedBy },
          workspaceId: run.workspaceId,
          analysisRunId: run.id,
          candidateId: 'not-a-candidate',
          action: 'confirm',
          reason: null,
        }).pipe(
          Effect.provide(layer(repository({ reviewDecisionCandidate }))),
          Effect.flip
        )
      )
    ).resolves.toMatchObject({
      _tag: 'InvalidAnalysisRunInputError',
      field: 'candidateId',
    });
    expect(reviewDecisionCandidate).not.toHaveBeenCalled();
  });

  it('claims and dispatches one available request', async () => {
    const claim = {
      eventId: '40000000-0000-4000-8000-000000000001',
      claimToken: '50000000-0000-4000-8000-000000000001',
    } as AnalysisRunOutboxClaim;
    const job = {
      id: '60000000-0000-4000-8000-000000000001',
      analysisRunId: run.id,
      workspaceId: run.workspaceId,
      kind: 'analysis.execute',
      version: 1,
      availableAt: new Date('2026-08-10T12:00:00.000Z'),
    } as AnalysisJob;
    const claimNextOutboxEvent = vi.fn(() =>
      Effect.succeed(Option.some(claim))
    );
    const dispatchOutboxEvent = vi.fn(() => Effect.succeed(job));

    const result = await Effect.runPromise(
      dispatchNextAnalysisRun({ dispatcherId: 'dispatcher-1' }).pipe(
        Effect.provide(
          layer(repository({ claimNextOutboxEvent, dispatchOutboxEvent }))
        )
      )
    );

    expect(result).toEqual(Option.some(job));
    expect(claimNextOutboxEvent).toHaveBeenCalledExactlyOnceWith({
      dispatcherId: 'dispatcher-1',
      leaseSeconds: 30,
    });
    expect(dispatchOutboxEvent).toHaveBeenCalledExactlyOnceWith(claim);
  });

  it('returns None without dispatching when no request is available', async () => {
    const dispatchOutboxEvent = vi.fn(() => Effect.die('unexpected dispatch'));
    const result = await Effect.runPromise(
      dispatchNextAnalysisRun({ dispatcherId: 'dispatcher-1' }).pipe(
        Effect.provide(
          layer(
            repository({
              claimNextOutboxEvent: () => Effect.succeed(Option.none()),
              dispatchOutboxEvent,
            })
          )
        )
      )
    );

    expect(Option.isNone(result)).toBe(true);
    expect(dispatchOutboxEvent).not.toHaveBeenCalled();
  });

  it('rejects an invalid dispatcher identity before repository access', async () => {
    const claimNextOutboxEvent = vi.fn(() => Effect.succeed(Option.none()));
    const result = await Effect.runPromise(
      dispatchNextAnalysisRun({ dispatcherId: '   ' }).pipe(
        Effect.provide(layer(repository({ claimNextOutboxEvent }))),
        Effect.result
      )
    );

    expect(result).toMatchObject({
      _tag: 'Failure',
      failure: { _tag: 'InvalidAnalysisRunInputError', field: 'dispatcherId' },
    });
    expect(claimNextOutboxEvent).not.toHaveBeenCalled();
  });

  it('acquires work with the fixed deterministic processor contract', async () => {
    const execution = {
      jobId: '60000000-0000-4000-8000-000000000001',
      attemptId: '70000000-0000-4000-8000-000000000001',
      analysisRunId: run.id,
      workspaceId: run.workspaceId,
      kind: 'analysis.execute',
      version: 1,
      attemptNumber: 1,
      leaseToken: '80000000-0000-4000-8000-000000000001',
      leaseExpiresAt: new Date('2026-08-10T12:01:00.000Z'),
      processorVersion: WORKSPACE_MESSAGE_INVENTORY_PROCESSOR_VERSION,
      traceContext,
    } as AnalysisJobExecution;
    const acquireNextJob = vi.fn(() => Effect.succeed(Option.some(execution)));

    await expect(
      Effect.runPromise(
        acquireNextAnalysisJob({
          workerId: 'worker-1',
          leaseSeconds: 60,
          processorVersion: WORKSPACE_MESSAGE_INVENTORY_PROCESSOR_VERSION,
        }).pipe(Effect.provide(layer(repository({ acquireNextJob }))))
      )
    ).resolves.toEqual(Option.some(execution));
    expect(acquireNextJob).toHaveBeenCalledExactlyOnceWith({
      workerId: 'worker-1',
      processorVersion: WORKSPACE_MESSAGE_INVENTORY_PROCESSOR_VERSION,
      leaseSeconds: 60,
    });
  });

  it('produces the same receipt and commits it through the lease boundary', async () => {
    const execution = {
      jobId: '60000000-0000-4000-8000-000000000001',
      attemptId: '70000000-0000-4000-8000-000000000001',
      analysisRunId: run.id,
      workspaceId: run.workspaceId,
      kind: 'analysis.execute',
      version: 1,
      attemptNumber: 1,
      leaseToken: '80000000-0000-4000-8000-000000000001',
      leaseExpiresAt: new Date('2026-08-10T12:01:00.000Z'),
      processorVersion: WORKSPACE_MESSAGE_INVENTORY_PROCESSOR_VERSION,
      traceContext,
    } as AnalysisJobExecution;
    const snapshot = {
      sources: [
        Schema.decodeUnknownSync(AnalysisJobSourceSchema)({
          messageId: '90000000-0000-4000-8000-000000000001',
          messageRevisionId: '91000000-0000-4000-8000-000000000001',
          authorUserId: run.requestedBy,
        }),
      ],
      sourceTruncated: false,
    };
    const processorLayer = layer(
      repository({ loadJobSources: () => Effect.succeed(snapshot) })
    );
    const firstReceipt = await Effect.runPromise(
      processAnalysisJob(execution).pipe(Effect.provide(processorLayer))
    );
    const secondReceipt = await Effect.runPromise(
      processAnalysisJob(execution).pipe(Effect.provide(processorLayer))
    );
    const completeJobSuccess = vi.fn(() =>
      Effect.succeed({
        id: execution.jobId,
        analysisRunId: execution.analysisRunId,
        workspaceId: execution.workspaceId,
        kind: execution.kind,
        version: execution.version,
        availableAt: new Date('2026-08-10T12:00:00.000Z'),
      } as AnalysisJob)
    );

    expect(firstReceipt).toEqual(secondReceipt);
    await Effect.runPromise(
      completeAnalysisJobSuccess({
        execution,
        receipt: firstReceipt,
        durationMilliseconds: 12,
      }).pipe(Effect.provide(layer(repository({ completeJobSuccess }))))
    );
    expect(completeJobSuccess).toHaveBeenCalledExactlyOnceWith({
      execution,
      resultFingerprint: firstReceipt.resultFingerprint,
      result: firstReceipt.result,
      durationMilliseconds: 12,
    });
  });

  it('commits a classified processor failure through the lease boundary', async () => {
    const execution = {
      jobId: '60000000-0000-4000-8000-000000000001',
      attemptId: '70000000-0000-4000-8000-000000000001',
      analysisRunId: run.id,
      workspaceId: run.workspaceId,
      kind: 'analysis.execute',
      version: 1,
      attemptNumber: 1,
      leaseToken: '80000000-0000-4000-8000-000000000001',
      leaseExpiresAt: new Date('2026-08-10T12:01:00.000Z'),
      processorVersion: WORKSPACE_MESSAGE_INVENTORY_PROCESSOR_VERSION,
      traceContext,
    } as AnalysisJobExecution;
    const completeJobFailure = vi.fn(() =>
      Effect.succeed({
        jobId: execution.jobId,
        analysisRunId: execution.analysisRunId,
        attemptNumber: 1,
        outcome: 'retry_scheduled' as const,
        failureCategory: 'provider.timeout',
        nextAvailableAt: new Date('2026-08-10T12:00:05.000Z'),
      })
    );

    await Effect.runPromise(
      completeAnalysisJobFailure({
        execution,
        failureCategory: 'provider.timeout',
        retryable: true,
        durationMilliseconds: 12,
      }).pipe(Effect.provide(layer(repository({ completeJobFailure }))))
    );

    expect(completeJobFailure).toHaveBeenCalledExactlyOnceWith({
      execution,
      failureCategory: 'provider.timeout',
      retryable: true,
      durationMilliseconds: 12,
    });
  });
});
