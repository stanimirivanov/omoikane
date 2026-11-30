import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Result, Schema } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import { AnalysisRunSchema } from '@omoikane/domain/analysis';
import { ChannelIdSchema } from '@omoikane/domain/channel';
import { WorkspaceIdSchema } from '@omoikane/domain/workspace';
import { AnalysisRunApiService } from '@client/core/analysis-run/analysis-run-api.service';
import { AnalysisRunsComponent } from './analysis-runs.component';
import {
  ANALYSIS_RUN_POLL_INTERVAL_MS,
  AnalysisRunsStore,
} from './analysis-runs.store';

const activeRun = (status: 'created' | 'queued' | 'running') =>
  Schema.decodeUnknownSync(AnalysisRunSchema)({
    id: '30000000-0000-4000-8000-000000000001',
    workspaceId: '20000000-0000-4000-8000-000000000001',
    channelId: '40000000-0000-4000-8000-000000000001',
    timeRange: {
      start: new Date('2026-08-04T12:00:00Z'),
      end: new Date('2026-08-11T12:00:00Z'),
    },
    requestedBy: '10000000-0000-4000-8000-000000000001',
    status,
    failureCategory: null,
    result: null,
    createdAt: new Date('2026-08-11T12:00:00Z'),
  });

describe('AnalysisRunsComponent', () => {
  it.each([
    ['created', 'Analysis accepted'],
    ['queued', 'Analysis queued'],
    ['running', 'Examining conversation'],
  ] as const)(
    'names the %s progress bar from its status heading',
    async (status, name) => {
      const run = activeRun(status);
      await TestBed.configureTestingModule({
        imports: [AnalysisRunsComponent],
        providers: [
          {
            provide: AnalysisRunApiService,
            useValue: {
              start: vi.fn().mockResolvedValue(Result.succeed(run)),
            },
          },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(AnalysisRunsComponent);
      fixture.componentRef.setInput('workspaceId', run.workspaceId);
      fixture.componentRef.setInput('channelId', run.channelId);
      fixture.detectChanges();
      await fixture.debugElement.injector.get(AnalysisRunsStore).start();
      fixture.detectChanges();

      const element: HTMLElement = fixture.nativeElement;
      const heading = element.querySelector('h4');
      expect(heading?.textContent).toBe(name);
      const bar = element.querySelector('[role="progressbar"]');
      expect.assert(bar);
      const labelId = bar.getAttribute('aria-labelledby');
      expect.assert(labelId);
      expect(document.getElementById(labelId)).toBe(heading);
    }
  );

  it('retries a failed status check and follows the same run to completion', async () => {
    const run = activeRun('queued');
    const start = vi.fn().mockResolvedValue(Result.succeed(run));
    const get = vi
      .fn()
      .mockResolvedValueOnce(Result.fail({ kind: 'unavailable' }))
      .mockResolvedValueOnce(Result.succeed({ ...run, status: 'running' }))
      .mockResolvedValueOnce(
        Result.succeed({
          ...run,
          status: 'failed',
          failureCategory: 'processing',
        })
      );
    await TestBed.configureTestingModule({
      imports: [AnalysisRunsComponent],
      providers: [{ provide: AnalysisRunApiService, useValue: { start, get } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(AnalysisRunsComponent);
    fixture.componentRef.setInput('workspaceId', run.workspaceId);
    fixture.componentRef.setInput('channelId', run.channelId);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const button = (label: string) =>
      Array.from(element.querySelectorAll('button')).find(
        (item) => item.textContent.trim() === label
      );

    vi.useFakeTimers();
    try {
      button('Start analysis')?.click();
      await vi.advanceTimersByTimeAsync(ANALYSIS_RUN_POLL_INTERVAL_MS);
      fixture.detectChanges();
      expect(element.querySelector('[role="alert"]')?.textContent).toContain(
        'unavailable'
      );
      const retry = button('Retry status');
      expect.assert(retry);
      retry.click();
      retry.click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(element.textContent).toContain('Examining conversation');
      expect(button('Retry status')).toBeUndefined();
      await vi.advanceTimersByTimeAsync(ANALYSIS_RUN_POLL_INTERVAL_MS * 2);
      fixture.detectChanges();
      expect(element.textContent).toContain('Analysis could not be completed');
      expect(get.mock.calls).toEqual(Array(3).fill([run.workspaceId, run.id]));
      expect(start).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders the proposed finding and its evidence count', async () => {
    const workspaceId = Schema.decodeUnknownSync(WorkspaceIdSchema)(
      '20000000-0000-4000-8000-000000000001'
    );
    const channelId = Schema.decodeUnknownSync(ChannelIdSchema)(
      '40000000-0000-4000-8000-000000000001'
    );
    const run = Schema.decodeUnknownSync(AnalysisRunSchema)({
      id: '30000000-0000-4000-8000-000000000001',
      workspaceId,
      channelId,
      timeRange: {
        start: new Date('2026-08-04T12:00:00.000Z'),
        end: new Date('2026-08-11T12:00:00.000Z'),
      },
      requestedBy: '10000000-0000-4000-8000-000000000001',
      status: 'succeeded',
      failureCategory: null,
      result: {
        id: '92000000-0000-4000-8000-000000000001',
        analysisRunId: '30000000-0000-4000-8000-000000000001',
        kind: 'workspace-message-inventory',
        processorVersion: 'analysis.workspace-message-inventory.v1',
        providerKind: 'deterministic',
        model: null,
        evaluationVersion: 'workspace-message-inventory.v1',
        sourceCount: 2,
        sourceTruncated: false,
        sources: [
          {
            messageId: '90000000-0000-4000-8000-000000000001',
            messageRevisionId: '91000000-0000-4000-8000-000000000001',
          },
          {
            messageId: '90000000-0000-4000-8000-000000000002',
            messageRevisionId: '91000000-0000-4000-8000-000000000002',
          },
        ],
        finding: {
          kind: 'workspace-message-inventory',
          status: 'proposed',
          title: 'Channel message inventory',
          summary: 'Analyzed 2 active messages from 1 participant.',
          confidence: 1,
        },
        createdAt: new Date('2026-08-11T12:00:00.000Z'),
      },
      createdAt: new Date('2026-08-11T11:59:00.000Z'),
    });
    const store = {
      run: signal(run),
      status: signal('idle'),
      error: signal(null),
      timeRangeStart: signal(new Date('2026-08-04T12:00:00.000Z')),
      timeRangeEnd: signal(new Date('2026-08-11T12:00:00.000Z')),
      canStart: vi.fn(() => true),
      canEditTimeRange: vi.fn(() => true),
      setTimeRangeStart: vi.fn(),
      setTimeRangeEnd: vi.fn(),
      selectScope: vi.fn(),
      start: vi.fn(),
    };

    TestBed.overrideComponent(AnalysisRunsComponent, {
      set: { providers: [{ provide: AnalysisRunsStore, useValue: store }] },
    });
    await TestBed.configureTestingModule({
      imports: [AnalysisRunsComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(AnalysisRunsComponent);
    fixture.componentRef.setInput('workspaceId', workspaceId);
    fixture.componentRef.setInput('channelId', channelId);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Channel message inventory'
    );
    expect(fixture.nativeElement.textContent).toContain(
      'Analyzed 2 active messages from 1 participant.'
    );
    expect(fixture.nativeElement.textContent).toContain(
      'Evidence: 2 immutable message revisions.'
    );
    expect(fixture.nativeElement.textContent).toContain('Proposed');
    const sourceTimes = fixture.nativeElement.querySelectorAll('time');
    expect(sourceTimes).toHaveLength(2);
    expect(sourceTimes[0].getAttribute('datetime')).toBe(
      '2026-08-04T12:00:00.000Z'
    );
    expect(sourceTimes[1].getAttribute('datetime')).toBe(
      '2026-08-11T12:00:00.000Z'
    );
  });

  it('renders proposed Decision Forensics output and resolvable evidence', async () => {
    const workspaceId = Schema.decodeUnknownSync(WorkspaceIdSchema)(
      '20000000-0000-4000-8000-000000000001'
    );
    const channelId = Schema.decodeUnknownSync(ChannelIdSchema)(
      '40000000-0000-4000-8000-000000000001'
    );
    const source = {
      messageId: '90000000-0000-4000-8000-000000000001',
      messageRevisionId: '91000000-0000-4000-8000-000000000001',
    };
    const run = Schema.decodeUnknownSync(AnalysisRunSchema)({
      id: '30000000-0000-4000-8000-000000000001',
      workspaceId,
      channelId,
      timeRange: {
        start: new Date('2026-09-01T12:00:00.000Z'),
        end: new Date('2026-09-08T12:00:00.000Z'),
      },
      requestedBy: '10000000-0000-4000-8000-000000000001',
      status: 'succeeded',
      failureCategory: null,
      result: {
        id: '92000000-0000-4000-8000-000000000001',
        analysisRunId: '30000000-0000-4000-8000-000000000001',
        kind: 'decision-forensics',
        processorVersion: 'analysis.decision-forensics.v1',
        providerKind: 'ollama',
        model: 'qwen3:8b',
        resultSchemaVersion: 'decision-forensics.result.v1',
        promptVersion: 'decision-forensics.extract.v1',
        promptDigest:
          'd0b179cc79776914ad559aef19e9060dd13bff3946200bbc6f7914a980e9fff1',
        evaluationVersion: 'decision-forensics.evaluation.v1',
        generationPolicy: {
          temperature: 0,
          maxOutputTokens: 8192,
          tools: false,
          repairAttempts: 0,
        },
        usage: { inputUnits: 42, outputUnits: 17 },
        sourceCount: 1,
        sourceTruncated: false,
        sources: [source],
        summary: 'Extracted one proposed decision candidate.',
        candidates: [
          {
            id: '93000000-0000-4000-8000-000000000001',
            status: 'proposed',
            review: null,
            title: 'Release timing',
            summary: 'The release will happen Friday.',
            disposition: 'made',
            confidence: 0.9,
            claims: [{ text: 'Release on Friday.', evidence: [source] }],
            assumptions: [
              { text: 'The date is this Friday.', evidence: [source] },
            ],
            participants: [
              {
                profileId: '10000000-0000-4000-8000-000000000001',
                role: 'decision-maker',
                evidence: [source],
              },
            ],
          },
        ],
        createdAt: new Date('2026-09-08T12:00:00.000Z'),
      },
      createdAt: new Date('2026-09-08T11:59:00.000Z'),
    });
    const store = {
      run: signal(run),
      status: signal('idle'),
      error: signal(null),
      reviewingCandidateId: signal(null),
      timeRangeStart: signal(new Date('2026-09-01T12:00:00.000Z')),
      timeRangeEnd: signal(new Date('2026-09-08T12:00:00.000Z')),
      canStart: vi.fn(() => true),
      canEditTimeRange: vi.fn(() => true),
      setTimeRangeStart: vi.fn(),
      setTimeRangeEnd: vi.fn(),
      selectScope: vi.fn(),
      start: vi.fn(),
      canReview: vi.fn(() => true),
      reviewCandidate: vi.fn(),
    };

    TestBed.overrideComponent(AnalysisRunsComponent, {
      set: { providers: [{ provide: AnalysisRunsStore, useValue: store }] },
    });
    await TestBed.configureTestingModule({
      imports: [AnalysisRunsComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(AnalysisRunsComponent);
    fixture.componentRef.setInput('workspaceId', workspaceId);
    fixture.componentRef.setInput('channelId', channelId);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('AI-generated proposed output');
    expect(text).toContain('Release timing');
    expect(text).toContain('Release on Friday.');
    expect(text).toContain('The date is this Friday.');
    expect(text).toContain('decision-maker');
    expect(text).toContain('42 input units');
    expect(text).toContain('17 output units');
    expect(text).toContain(source.messageRevisionId);
    expect(
      fixture.nativeElement
        .querySelector('[role="meter"]')
        ?.getAttribute('aria-valuenow')
    ).toBe('90');
    const sourceTimes = fixture.nativeElement.querySelectorAll('time');
    expect(sourceTimes).toHaveLength(2);
    expect(sourceTimes[0].getAttribute('datetime')).toBe(
      '2026-09-01T12:00:00.000Z'
    );
    expect(sourceTimes[1].getAttribute('datetime')).toBe(
      '2026-09-08T12:00:00.000Z'
    );
    expect(fixture.nativeElement.querySelector('a')?.getAttribute('href')).toBe(
      `/?message=${source.messageId}`
    );
    const reason = fixture.nativeElement.querySelector(
      'textarea'
    ) as HTMLTextAreaElement;
    reason.value = 'Confirmed in planning.';
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll(
        'button'
      ) as NodeListOf<HTMLButtonElement>
    );
    buttons.find((button) => button.textContent?.includes('Confirm'))?.click();
    expect(store.reviewCandidate).toHaveBeenCalledExactlyOnceWith(
      '93000000-0000-4000-8000-000000000001',
      'confirm',
      'Confirmed in planning.'
    );
  });
});
