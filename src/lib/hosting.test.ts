import { describe, expect, it, vi } from 'vitest';
import { breakdown, item, metrics } from '../pages/hosting/testData';
import { concentration, density, hostingCsv, hostingState, paginate, ranked, ratio } from './hosting';
import { snapshotCache } from './hooks/useHosting';

const parse = (query: string) => hostingState(new URLSearchParams(query));

describe('hosting statistics', () => {
  it('restores scoped filters and validates URL input', () => {
    expect(parse('tab=ip&country=kr,KR,,JP,x&asn=AS64500&provider=unknown&size=10&page=2&sortBy=players&q=abc'))
      .toMatchObject({ countries: ['JP', 'KR'], asn: 64500, provider: 'unknown', size: 10, page: 2, metric: 'players', search: 'abc' });
    expect(parse('tab=ip&asn=4294967296&provider=a.b&size=-1&page=0&sortBy=invalid'))
      .toMatchObject({ asn: undefined, provider: undefined, size: 25, page: 1, sortBy: 'servers' });
    expect(parse('country=' + Array.from('ABCDEFGHIJKLMNOPQRSTUV', c => 'A' + c).join(',')).countries).toHaveLength(20);
    expect(parse('tab=provider&asn=123').asn).toBeUndefined();
  });

  it('keeps unknown in the denominator and uses the chosen metric independently', () => {
    const data = { ...breakdown, items: [
      item('unknown', { players: 9, servers: 1 }), item('a', { players: 3, servers: 7 }), item('b', { players: 8, servers: 2 }),
    ] };
    expect(concentration(data, 'players').shares.map(row => row.share)).toEqual([0.4, 0.55, 0.55, 0.55]);
    expect(concentration(data, 'players').thresholds.map(row => row.count)).toEqual([2, null, null]);
    expect(concentration(data, 'servers').thresholds.map(row => row.count)).toEqual([1, 2, 2]);
    expect(concentration({ ...data, totals: { ...metrics, players: 0 }, items: [] }, 'players').shares[0].share).toBeNull();
    expect(ratio(0, 1)).toBe(0);
    expect(ratio(0, 0)).toBeNull();
  });

  it('sorts exact density numerically and keeps unknown out of the comparison', () => {
    const items = ['unknown', '10', '2', '1', '5'].map(id => item(id, { ips: 1, servers: Number(id) || 7 }));
    expect(ranked(items, parse('tab=density'), String).map(row => row.id)).toEqual(['1', '2', '5', '10', 'unknown']);
    expect(density(items).buckets).toEqual([1, 1, 0, 0, 2]);
    expect(density(items).split.map(row => row.servers)).toEqual([1, 17]);
  });

  it('searches IPv6, networks and providers and paginates after sorting', () => {
    const rows = [item('2001:db8::1'), item('192.0.2.1', { activeServers: 8 })];
    for (const q of ['AS64500', 'networks', 'hosting']) {
      expect(ranked(rows, parse('tab=ip&q=' + q), String)).toHaveLength(2);
    }
    expect(ranked(rows, parse('tab=ip&q=db8'), String)).toEqual([rows[0]]);
    expect(paginate(ranked(rows, parse('tab=ip&sortBy=activeServers'), String), 1, 1).visible).toEqual([rows[1]]);
    expect(paginate(rows, 1, 99).page).toBe(2);
  });

  it('writes UTF-8 BOM, quotes and guards spreadsheet cells', () => {
    expect(hostingCsv([['a,"b"', ' =1'], ['@x', 'a\nb']])).toBe('\uFEFF"a,""b""","\' =1"\r\n"\'@x","a\nb"');
  });

  it('shares pending loads and expires successes after a minute, failures immediately', async () => {
    const read = snapshotCache<number>();
    const load = vi.fn(async () => 1);
    vi.useFakeTimers();
    try {
      await Promise.all([read('a', load), read('a', load)]);
      await read('a', load);
      expect(load).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(60_000);
      await read('a', load);
      expect(load).toHaveBeenCalledTimes(2);
      await expect(read('b', async () => { throw new Error('503'); })).rejects.toThrow('503');
      expect(await read('b', load)).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
