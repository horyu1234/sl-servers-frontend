import { useEffect, useState } from 'react';
import { getHostingBreakdownAPI, getHostingStatsAPI } from '../api/stats';
import type { HostingState } from '../hosting';
import type { HostingBreakdown, HostingStatsResponse } from '../../types/api';

export function snapshotCache<T>(cacheable: (data: T) => boolean = () => true) {
  const entries = new Map<string, { until: number; pending: Promise<T> }>();
  return (key: string, load: () => Promise<T>) => {
    for (const [id, entry] of entries) {
      if (entry.until <= Date.now()) entries.delete(id);
    }
    const cached = entries.get(key);
    if (cached) return cached.pending;
    const entry = { until: Infinity, pending: load() };
    entries.set(key, entry);
    entry.pending.then(data => {
      entry.until = cacheable(data) ? Date.now() + 60_000 : 0;
      // Keep in-flight requests shared even if the visitor changes filters rapidly.
      for (const [id, cached] of entries) {
        if (entries.size <= 24) break;
        if (cached.until !== Infinity) entries.delete(id);
      }
    }, () => entries.delete(key));
    return entry.pending;
  };
}

const details = snapshotCache<HostingBreakdown>(data => data.providersAvailable);
const summaries = snapshotCache<HostingStatsResponse>();

type Result<T> = { key: string; data?: T; failed?: boolean };

function useSnapshot<T>(key: string, load: () => Promise<T>) {
  const [result, setResult] = useState<Result<T>>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!key) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const data = await load();
        if (!current) return;
        setResult({ key, data });
        timer = setTimeout(() => {
          if (document.hidden) document.addEventListener('visibilitychange', refresh, { once: true });
          else void refresh();
        }, 60_000);
      } catch {
        if (current) setResult({ key, failed: true });
      }
    }
    void refresh();
    return () => {
      current = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
    // The key includes every request parameter. UI-only changes must not reload the snapshot.
  }, [key, attempt]);
  return {
    ...(result?.key === key ? result : {}),
    retry: () => {
      setResult(undefined);
      setAttempt(n => n + 1);
    },
  };
}

export function useHosting({ tab, group, countries, asn, provider, metric }: HostingState) {
  const country = countries.join(',') || undefined;
  const query = { groupBy: group, country, asn, provider };
  const key = JSON.stringify(query);
  const breakdown = useSnapshot(key, () => details(key, async () => (await getHostingBreakdownAPI(query)).data));
  const summaryKey = tab === 'overview' ? JSON.stringify([country, metric]) : '';
  const summary = useSnapshot(summaryKey, () => summaries(summaryKey, async () =>
    (await getHostingStatsAPI({ groupBy: 'provider', country, sortBy: metric, limit: 10 })).data));
  return { breakdown, summary };
}
