import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { FetchError, InvalidResponseError } from '#lib/connectors/http.js';
import { classify, parseRetryAfter } from './errors';

describe('orchestration error classification', () => {
  it('classifies schema drift as permanent', () => {
    const err = new z.ZodError([]);
    expect(classify(err)).toEqual({
      tier: 'permanent',
      statusCode: null,
      retryAfterSeconds: null,
      errorClass: 'schema_drift'
    });
  });

  it('classifies auth and not-found statuses as permanent', () => {
    expect(classify(new FetchError(401, 'unauthorized'))).toMatchObject({
      tier: 'permanent',
      statusCode: 401,
      errorClass: 'auth_dead'
    });
    expect(classify(new FetchError(403, 'forbidden'))).toMatchObject({
      tier: 'permanent',
      statusCode: 403,
      errorClass: 'auth_dead'
    });
    expect(classify(new FetchError(404, 'missing'))).toMatchObject({
      tier: 'permanent',
      statusCode: 404,
      errorClass: 'not_found'
    });
  });

  it('classifies rate limits with Retry-After', () => {
    const err = new FetchError(429, 'slow down', new Headers({ 'Retry-After': '42' }));
    expect(classify(err)).toEqual({
      tier: 'rate_limited',
      statusCode: 429,
      retryAfterSeconds: 42,
      errorClass: 'rate_limited'
    });
  });

  it('classifies responses that retrying cannot fix as permanent', () => {
    expect(classify(new InvalidResponseError('invalid JSON response', 200))).toMatchObject({
      tier: 'permanent',
      statusCode: 200,
      errorClass: 'invalid_response'
    });
    expect(classify(new FetchError(410, 'gone'))).toMatchObject({ tier: 'permanent', statusCode: 410 });
    expect(classify(new FetchError(400, 'bad request'))).toMatchObject({ tier: 'permanent', statusCode: 400 });
    expect(classify(new FetchError(408, 'timeout'))).toMatchObject({ tier: 'transient', statusCode: 408 });
  });

  it('classifies 5xx and unknown errors as transient', () => {
    expect(classify(new FetchError(502, 'bad gateway'))).toEqual({
      tier: 'transient',
      statusCode: 502,
      retryAfterSeconds: 300,
      errorClass: 'upstream_5xx'
    });
    expect(classify(new Error('socket closed'))).toEqual({
      tier: 'transient',
      statusCode: null,
      retryAfterSeconds: 300,
      errorClass: 'network_or_unknown'
    });
  });

  it('classifies several failures by the one that retrying cannot fix', () => {
    const outage = new FetchError(503, 'down');
    expect(classify(new AggregateError([outage, outage])).tier).toBe('transient');
    expect(classify(new AggregateError([outage, new InvalidResponseError('gone')])).tier).toBe('permanent');
  });

  it('parses date Retry-After values', () => {
    vi.setSystemTime(new Date('2026-05-04T00:00:00Z'));
    expect(parseRetryAfter(new Headers({ 'Retry-After': 'Mon, 04 May 2026 00:05:00 GMT' }))).toBe(300);
    vi.useRealTimers();
  });
});
