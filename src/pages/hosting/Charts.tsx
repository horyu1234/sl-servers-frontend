import React from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { Card } from '../../components/ui/card';
import { concentration, density, ratio, type Metric } from '../../lib/hosting';
import { useSiteContext } from '../../lib/hooks/useSiteContext';
import type { HostingBreakdown, HostingStatsResponse } from '../../types/api';
import { CsvButton } from './CsvButton';
import { hostingFormat, type Change } from './format';

function ShareBar({ value, secondary }: { value: number | null; secondary?: boolean }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted">
      {value !== null && <div className={secondary ? 'h-full bg-muted-foreground' : 'h-full bg-primary'}
                              style={{ width: value * 100 + '%' }} />}
    </div>
  );
}

export function ProviderRanking({ summary, metric, change }: { summary: HostingStatsResponse; metric: Metric; change: Change }) {
  const ctx = useSiteContext();
  const { label, percent, time } = hostingFormat(ctx);
  const entries = [
    ...summary.items,
    { ...summary.other, id: 'other', name: label('other') },
    { ...summary.unknown, id: 'unknown', name: label('unknown') },
  ];
  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{label('topProviders')} · {label(metric)}</h2>
        <div className="flex items-center gap-4">
          <button className="text-sm underline underline-offset-4" onClick={() => change({ tab: 'provider' })}>{label('allProviders')} →</button>
          <CsvButton name="overview" rows={() => [
            ['provider', 'servers', 'players', 'serverShare', 'playerShare'].map(label),
            ...entries.map(row => [row.name, ctx.number(row.servers), ctx.number(row.players), percent(row.serverShare), percent(row.playerShare)]),
          ]} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{label('estimate')} · {time(summary.snapshotAt)}</p>
      {entries.map((row, i) => {
        const share = metric === 'servers' ? row.serverShare : row.playerShare;
        const extra = i >= summary.items.length;
        return (
          <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm sm:grid-cols-[minmax(10rem,1fr)_3fr_9rem]">
            <button disabled={!row.servers} className="text-left wrap-anywhere enabled:hover:underline"
                    onClick={() => change(row.id === 'other' ? { tab: 'provider' } : { tab: 'ip', provider: row.id })}>
              {!extra && <span className="mr-2 text-muted-foreground">{ctx.number(i + 1)}</span>}{row.name}
            </button>
            <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-auto"><ShareBar value={share} secondary={extra} /></div>
            <div className="text-right tabular-nums">{ctx.number(row[metric])} <span className="inline-block w-20 text-muted-foreground">{percent(share)}</span></div>
          </div>
        );
      })}
    </Card>
  );
}

export function Concentration({ data, metric }: { data: HostingBreakdown; metric: Metric }) {
  const ctx = useSiteContext();
  const { label, percent } = hostingFormat(ctx);
  const { shares, thresholds } = concentration(data, metric);
  const top = (n: number) => ctx.t('hosting.top', { n: ctx.number(n) });
  const minimum = (count: number | null) => {
    if (count !== null) return ctx.number(count);
    return data.totals[metric] ? label('unreachable') : '—';
  };
  return (
    <Card className="space-y-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{label(data.query.groupBy)} · {label(metric)}</h2>
        <CsvButton name={'concentration-' + data.query.groupBy + '-' + metric} rows={() => [
          [label(data.query.groupBy), label(metric)],
          ...shares.map(({ n, share }) => [top(n), percent(share)]),
          [label('concentration'), label('minimum')],
          ...thresholds.map(({ percent: target, count }) => [percent(target / 100), minimum(count)]),
        ]} />
      </div>
      <p className="text-sm text-muted-foreground">{label('concentrationNote')}</p>
      {shares.map(({ n, share }) => (
        <div key={n} className="grid grid-cols-[5rem_1fr_5rem] items-center gap-2 text-sm tabular-nums">
          {top(n)}<ShareBar value={share} /><span className="text-right">{percent(share)}</span>
        </div>
      ))}
      <h3 className="text-sm font-medium">{label('minimum')}</h3>
      <dl className="grid grid-cols-3 gap-2">
        {thresholds.map(({ percent: target, count }) => (
          <div className="rounded-md bg-muted p-3" key={target}>
            <dt className="text-xs text-muted-foreground">{percent(target / 100)}</dt>
            <dd className="mt-1 font-semibold">{minimum(count)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

export function Density({ data }: { data: HostingBreakdown }) {
  const ctx = useSiteContext();
  const { label, percent } = hostingFormat(ctx);
  const { buckets, split } = density(data.items);
  const chart = buckets.map((ips, i) => ({ ips, name: ctx.number(i + 1) + (i === 4 ? '+' : '') }));
  return (
    <Card className="grid min-w-0 items-center gap-6 p-4 md:grid-cols-2">
      <div className="min-w-0">
        <h2 className="mb-3 font-semibold">{label('densityTitle')}</h2>
        <ResponsiveContainer width="100%" height={210}>
          <BarChart data={chart} margin={{ top: 24 }}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            <XAxis dataKey="name" tick={{ fill: 'currentColor', fontSize: 12 }} />
            <YAxis hide domain={[0, 'dataMax']} />
            <Bar dataKey="ips" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              <LabelList position="top" fill="currentColor" fontSize={12} formatter={value => ctx.number(Number(value))} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="space-y-4 text-sm">
        {split.map((counts, i) => <div key={i} className="space-y-2">
          <h3 className="font-semibold">{label(i ? 'multiple' : 'single')}</h3>
          {(['servers', 'players'] as const).map(key => {
            const value = ratio(counts[key], data.totals[key]);
            return <div key={key} className="grid grid-cols-[5rem_1fr_5rem] items-center">
              {label(key)}<ShareBar value={value} secondary={key === 'players'} /><span className="text-right">{percent(value)}</span>
            </div>;
          })}
        </div>)}
        <p className="text-xs text-muted-foreground">{label('densityNote')}</p>
      </div>
    </Card>
  );
}
