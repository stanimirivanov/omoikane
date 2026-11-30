import { Result, Schema } from 'effect';
import { describe, expect, it } from 'vitest';
import { ArchivedWorkspaceSchema, WorkspaceSchema } from './workspace';

const decodeWorkspace = Schema.decodeUnknownResult(WorkspaceSchema);

describe('WorkspaceSchema', () => {
  it('decodes an active navigation projection', () => {
    const result = decodeWorkspace({
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Omoikane Development',
      slug: 'omoikane-development',
      description: null,
    });

    expect(Result.isSuccess(result)).toBe(true);
  });

  it.each([
    { field: 'id', value: 'not-a-uuid' },
    { field: 'name', value: '   ' },
    { field: 'slug', value: 'Not Normalized' },
  ])('rejects an invalid $field', ({ field, value }) => {
    const result = decodeWorkspace({
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Omoikane Development',
      slug: 'omoikane-development',
      description: null,
      [field]: value,
    });

    expect(Result.isFailure(result)).toBe(true);
  });
});

describe('ArchivedWorkspaceSchema', () => {
  it('decodes an archived projection timestamp to a Date', () => {
    const result = Schema.decodeUnknownSync(ArchivedWorkspaceSchema)({
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Omoikane Development',
      slug: 'omoikane-development',
      description: null,
      archivedAt: '2026-08-08T09:00:00.000Z',
    });

    expect(result.archivedAt).toEqual(new Date('2026-08-08T09:00:00.000Z'));
  });
});
