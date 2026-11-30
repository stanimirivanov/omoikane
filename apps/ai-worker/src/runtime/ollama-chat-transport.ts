import { Effect } from 'effect';
import type {
  OllamaChatRequest,
  OllamaChatTransport,
  OllamaChatTransportError,
} from '@omoikane/infrastructure/analysis';

const MAX_RESPONSE_CHARACTERS = 1_000_000;

const chatEndpoint = (baseUrl: string): string => {
  const normalized = new URL(baseUrl);
  if (!normalized.pathname.endsWith('/')) {
    normalized.pathname += '/';
  }
  return new URL('api/chat', normalized).toString();
};

// Preserve the existing limit in decoded UTF-16 code units. Decode large
// network chunks in slices so the limit also bounds temporary strings.
const readJsonBody = async (response: Response): Promise<unknown> => {
  if (response.body === null) return null;
  const decoder = new TextDecoder();
  let text = '';
  for await (const chunk of response.body) {
    const sliceBytes = 64 * 1024;
    for (let start = 0; start < chunk.length; start += sliceBytes) {
      text += decoder.decode(chunk.subarray(start, start + sliceBytes), {
        stream: true,
      });
      // Returning from async iteration cancels the unread response stream.
      if (text.length > MAX_RESPONSE_CHARACTERS) return null;
    }
  }
  text += decoder.decode();
  if (text.length > MAX_RESPONSE_CHARACTERS) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};

/**
 * Implements the runtime-owned HTTP and cancellation boundary for Ollama.
 * Response text and thrown transport details never cross the safe adapter seam.
 */
export const makeNodeOllamaChatTransport = (
  baseUrl: string,
  fetchImplementation: typeof globalThis.fetch = globalThis.fetch
): OllamaChatTransport => ({
  chat: (
    request: OllamaChatRequest,
    timeoutMilliseconds: number
  ): Effect.Effect<
    { readonly status: number; readonly body: unknown },
    OllamaChatTransportError
  > =>
    Effect.tryPromise({
      try: async (signal) => {
        const response = await fetchImplementation(chatEndpoint(baseUrl), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
          signal,
        });
        return {
          status: response.status,
          body: response.ok ? await readJsonBody(response) : null,
        };
      },
      catch: (): OllamaChatTransportError => ({ reason: 'unavailable' }),
    }).pipe(
      Effect.timeoutOrElse({
        duration: timeoutMilliseconds,
        orElse: () => Effect.fail({ reason: 'timeout' } as const),
      })
    ),
});
