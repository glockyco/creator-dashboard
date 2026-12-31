import type { Cookies } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { selectRange } from './range';

function cookieJar(range?: string) {
  const values = new Map(range === undefined ? [] : [['range', range]]);
  return {
    get: (name: string) => values.get(name),
    set: (name: string, value: string) => values.set(name, value)
  } as unknown as Cookies;
}
const page = (query = '') => new URL(`https://dashboard.example/${query}`);

describe('selectRange', () => {
  it('remembers a chosen range for pages opened without one', () => {
    const cookies = cookieJar();

    expect(selectRange(page(), cookies)).toBe('30d');
    expect(selectRange(page('?range=7d'), cookies)).toBe('7d');
    expect(selectRange(page(), cookies)).toBe('7d');
  });

  it('rejects an unknown range in the URL but ignores one in the cookie', () => {
    expect(() => selectRange(page('?range=1y'), cookieJar())).toThrow(expect.objectContaining({ status: 400 }));
    expect(selectRange(page(), cookieJar('1y'))).toBe('30d');
  });
});
