import { describe, expect, it } from 'vitest';

import { sendFailureOf } from './send-failure';

describe('sendFailureOf', () => {
  it.each([
    [{ status: 0 }, 'retry'],
    [{ status: 503 }, 'retry'],
    [{ status: 429 }, 'retry'],
    [new Error('Timeout'), 'retry'],
    [{ status: 401 }, 'signed_out'],
    [{ status: 403 }, 'refused'],
    [{ status: 404 }, 'refused'],
    [{ status: 409 }, 'refused'],
    [{ status: 422 }, 'refused'],
  ])('%o demande « %s »', (error, kind) => {
    expect(sendFailureOf(error).kind).toBe(kind);
  });
});
