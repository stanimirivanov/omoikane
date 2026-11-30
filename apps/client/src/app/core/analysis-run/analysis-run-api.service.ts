import { Injectable, inject } from '@angular/core';
import { Result, Schema } from 'effect';
import {
  AnalysisDecisionReviewSchema,
  AnalysisRunSchema,
  type AnalysisDecisionCandidateId,
  type AnalysisDecisionReview,
  type AnalysisDecisionReviewAction,
  type AnalysisRun,
  type AnalysisTimeRange,
} from '@omoikane/domain/analysis';
import { environment } from '@client-environments/environment';
import { AuthenticationApplicationService } from '../authentication/authentication-application.service';

export interface AnalysisRunApiError {
  readonly kind:
    | 'authentication'
    | 'invalid-request'
    | 'not-found'
    | 'conflict'
    | 'unavailable';
}

const decodeResponse = Schema.decodeUnknownResult(
  Schema.toCodecJson(AnalysisRunSchema)
);
const decodeReviewResponse = Schema.decodeUnknownResult(
  Schema.toCodecJson(AnalysisDecisionReviewSchema)
);

/** Browser HTTP boundary for the first trusted server capability. */
@Injectable({ providedIn: 'root' })
export class AnalysisRunApiService {
  private readonly authentication = inject(AuthenticationApplicationService);

  start(
    workspaceId: string,
    channelId: string,
    timeRange: AnalysisTimeRange
  ): Promise<Result.Result<AnalysisRun, AnalysisRunApiError>> {
    return this.request('POST', workspaceId, undefined, {
      channelId,
      timeRange: {
        start: timeRange.start.toISOString(),
        end: timeRange.end.toISOString(),
      },
    });
  }

  get(
    workspaceId: string,
    analysisRunId: string
  ): Promise<Result.Result<AnalysisRun, AnalysisRunApiError>> {
    return this.request('GET', workspaceId, analysisRunId);
  }

  async reviewCandidate(
    workspaceId: string,
    analysisRunId: string,
    candidateId: AnalysisDecisionCandidateId,
    action: AnalysisDecisionReviewAction,
    reason: string | null
  ): Promise<Result.Result<AnalysisDecisionReview, AnalysisRunApiError>> {
    const tokenResult = await this.authentication.currentAccessToken();
    if (Result.isFailure(tokenResult)) {
      return Result.fail({ kind: 'authentication' });
    }

    let response: Response;
    try {
      response = await fetch(
        `${environment.server.url}/api/v1/workspaces/${workspaceId}/analysis-runs/${analysisRunId}/candidates/${candidateId}/review`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokenResult.success}`,
            'Content-Type': 'application/json',
            'X-Request-Id': crypto.randomUUID(),
          },
          body: JSON.stringify({ action, reason }),
        }
      );
    } catch {
      return Result.fail({ kind: 'unavailable' });
    }

    if (!response.ok) {
      return Result.fail({ kind: this.errorKind(response.status) });
    }

    try {
      return Result.mapError(
        decodeReviewResponse(await response.json()),
        () => ({
          kind: 'unavailable' as const,
        })
      );
    } catch {
      return Result.fail({ kind: 'unavailable' });
    }
  }

  private errorKind(status: number): AnalysisRunApiError['kind'] {
    return status === 400
      ? 'invalid-request'
      : status === 404
        ? 'not-found'
        : status === 409
          ? 'conflict'
          : status === 401
            ? 'authentication'
            : 'unavailable';
  }

  private async request(
    method: 'GET' | 'POST',
    workspaceId: string,
    analysisRunId?: string,
    body?: Readonly<Record<string, unknown>>
  ): Promise<Result.Result<AnalysisRun, AnalysisRunApiError>> {
    const tokenResult = await this.authentication.currentAccessToken();
    if (Result.isFailure(tokenResult)) {
      return Result.fail({ kind: 'authentication' });
    }

    const suffix = analysisRunId === undefined ? '' : `/${analysisRunId}`;
    let response: Response;
    try {
      response = await fetch(
        `${environment.server.url}/api/v1/workspaces/${workspaceId}/analysis-runs${suffix}`,
        {
          method,
          headers: {
            Authorization: `Bearer ${tokenResult.success}`,
            'X-Request-Id': crypto.randomUUID(),
            ...(body === undefined
              ? {}
              : { 'Content-Type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }
      );
    } catch {
      return Result.fail({ kind: 'unavailable' });
    }

    if (!response.ok) {
      return Result.fail({
        kind: this.errorKind(response.status),
      });
    }

    try {
      const decoded = decodeResponse(await response.json());
      return Result.mapError(decoded, () => ({ kind: 'unavailable' as const }));
    } catch {
      return Result.fail({ kind: 'unavailable' });
    }
  }
}
