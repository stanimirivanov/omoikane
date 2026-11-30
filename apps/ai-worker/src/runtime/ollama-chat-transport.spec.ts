import { Effect, Fiber } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import { DECISION_EXTRACTION_OUTPUT_JSON_SCHEMA } from '@omoikane/application/analysis';
import type { OllamaChatRequest } from '@omoikane/infrastructure/analysis';
import { makeNodeOllamaChatTransport } from './ollama-chat-transport';

const request: OllamaChatRequest = {
  model: 'qwen3:8b',
  messages: [{ role: 'system', content: 'policy' }],
  format: DECISION_EXTRACTION_OUTPUT_JSON_SCHEMA,
  stream: false,
  think: false,
  options: { temperature: 0, num_predict: 8192 },
};

describe('makeNodeOllamaChatTransport', () => {
  it('posts JSON to the configured chat endpoint and decodes unknown JSON', async () => {
    const fetchImplementation = vi.fn().mockResolvedValue(
      new Response('{"done":true}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const transport = makeNodeOllamaChatTransport(
      'http://127.0.0.1:11434/ollama',
      fetchImplementation
    );

    await expect(
      Effect.runPromise(transport.chat(request, 1000))
    ).resolves.toEqual({ status: 200, body: { done: true } });
    expect(fetchImplementation).toHaveBeenCalledExactlyOnceWith(
      'http://127.0.0.1:11434/ollama/api/chat',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(request),
        signal: expect.any(AbortSignal),
      })
    );
  });

  it('does not read provider error bodies', async () => {
    const text = vi.fn();
    const fetchImplementation = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      text,
    });
    const transport = makeNodeOllamaChatTransport(
      'http://127.0.0.1:11434',
      fetchImplementation
    );

    await expect(
      Effect.runPromise(transport.chat(request, 1000))
    ).resolves.toEqual({ status: 429, body: null });
    expect(text).not.toHaveBeenCalled();
  });

  it('classifies its own abort deadline without exposing the thrown cause', async () => {
    const fetchImplementation = vi.fn(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new Error('PRIVATE_TIMEOUT_SENTINEL'))
          );
        })
    );
    const transport = makeNodeOllamaChatTransport(
      'http://127.0.0.1:11434',
      fetchImplementation
    );

    const attempt = Effect.flip(transport.chat(request, 10));
    const failure = await Effect.runPromise(attempt);
    expect(failure).toEqual({ reason: 'timeout' });
    expect(JSON.stringify(failure)).not.toContain('PRIVATE_TIMEOUT_SENTINEL');

    fetchImplementation.mockRejectedValueOnce(new Error('offline'));
    await expect(Effect.runPromise(attempt)).resolves.toEqual({
      reason: 'unavailable',
    });
    fetchImplementation.mockRejectedValueOnce(new Error('offline'));
    await expect(
      Effect.runPromise(Effect.all([attempt, attempt], { concurrency: 2 }))
    ).resolves.toEqual([{ reason: 'unavailable' }, { reason: 'timeout' }]);
  });

  it('accepts an exact-limit JSON body even when a UTF-8 character spans chunks', async () => {
    const content = '🚀'.repeat(499_999);
    const bytes = new TextEncoder().encode(JSON.stringify(content));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.subarray(0, 3));
        controller.enqueue(bytes.subarray(3));
        controller.close();
      },
    });
    const transport = makeNodeOllamaChatTransport(
      'http://localhost',
      async () => new Response(stream)
    );
    const response = await Effect.runPromise(transport.chat(request, 1000));
    expect(response.body).toBe(content);
  });

  it('cancels the unread stream as soon as the body crosses the limit', async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(1_000_001));
      },
      cancel,
    });
    const transport = makeNodeOllamaChatTransport(
      'http://localhost',
      async () => new Response(stream)
    );
    await expect(
      Effect.runPromise(transport.chat(request, 1000))
    ).resolves.toEqual({ status: 200, body: null });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('returns a null body for malformed JSON', async () => {
    const transport = makeNodeOllamaChatTransport(
      'http://localhost',
      async () => new Response('{')
    );
    await expect(
      Effect.runPromise(transport.chat(request, 1000))
    ).resolves.toEqual({ status: 200, body: null });
  });

  it('aborts fetch when the caller interrupts', async () => {
    const aborted = vi.fn();
    const transport = makeNodeOllamaChatTransport(
      'http://localhost',
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted();
            reject(new Error('aborted'));
          });
        })
    );
    const fiber = Effect.runFork(transport.chat(request, 60_000));
    await Effect.runPromise(Effect.yieldNow);
    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(aborted).toHaveBeenCalledOnce();
  });
});
