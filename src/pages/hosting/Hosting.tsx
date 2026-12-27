import React, { useRef } from 'react';
import { CircleHelp, RotateCcw, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { ModelPage } from '../../components/site/ModelPage';
import { StatTile } from '../../components/shared/StatTile';
import { CountryMultiSelect } from '../../components/stats/CountryMultiSelect';
import { StatsNav } from '../../components/stats/StatsNav';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import { Skeleton } from '../../components/ui/skeleton';
import { dimensions, hostingState, ratio, sorts, tabs, type HostingState } from '../../lib/hosting';
import { useHosting } from '../../lib/hooks/useHosting';
import { useSiteContext } from '../../lib/hooks/useSiteContext';
import { hostingModel } from '../../site/pages/hosting';
import type { HostingBreakdown, HostingStatsResponse } from '../../types/api';
import { BreakdownTable } from './BreakdownTable';
import { Concentration, Density, ProviderRanking } from './Charts';
import { hostingFormat, type Change } from './format';
import styles from './Hosting.module.css';

function Help({ term }: { term: string }) {
  const { label } = hostingFormat(useSiteContext());
  return (
    <Popover>
      <PopoverTrigger className="inline-flex items-center gap-1 underline decoration-dotted underline-offset-4" title={label(term + 'Help')}>
        {label(term)} <CircleHelp size={14} />
      </PopoverTrigger>
      <PopoverContent className="text-sm">{label(term + 'Help')}</PopoverContent>
    </Popover>
  );
}

function Totals({ data, summary }: { data: HostingBreakdown; summary?: HostingStatsResponse }) {
  const ctx = useSiteContext();
  const { number } = ctx;
  const { label, percent, average } = hostingFormat(ctx);
  const { totals: m, providersAvailable } = data;
  const part = (value: number, total: number) => number(value) + ' · ' + percent(ratio(value, total));
  const details = [
    ['providerCount', providersAvailable ? number(m.providerCount) : '—'],
    ['identified', providersAvailable && summary ? percent(ratio(summary.identified.servers, summary.totals.servers)) : '—'],
    ['serversPerIp', average(m.serversPerIp)],
    ['playersPerServer', average(m.playersPerServer)],
    ['activeServers', part(m.activeServers, m.servers)],
    ['emptyServers', part(m.emptyServers, m.servers)],
    ['multiServerIps', part(m.multiServerIps, m.ips)],
    ['unparsedServers', number(m.unparsedServers)],
  ];
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(['servers', 'players', 'ips', 'asnCount'] as const).map(key =>
          <StatTile key={key} label={label(key)} value={number(m[key])} />)}
      </div>
      <Card className="p-4">
        <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
          {details.map(([key, value]) => <div key={key}>
            <dt className="text-xs text-muted-foreground">{label(key)}</dt>
            <dd className="mt-1 font-medium tabular-nums">{value}</dd>
          </div>)}
        </dl>
        <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">{label('activeNote')}</p>
      </Card>
    </>
  );
}

function Filters({ state, change, providerName }: { state: HostingState; change: Change; providerName?: string | null }) {
  const { label } = hostingFormat(useSiteContext());
  const { tab, countries, group, search, sortBy, provider, asn } = state;
  const detail = tab !== 'concentration' && tab !== 'overview' && tab !== 'density';
  return (
    <>
      <nav className="flex flex-wrap gap-1 rounded-lg bg-muted p-1" aria-label={label('title')}>
        {tabs.map(key => (
          <Button key={key} size="sm" variant={key === tab ? 'default' : 'ghost'} aria-pressed={key === tab}
                  onClick={() => change({ tab: key, q: undefined, provider: undefined, asn: undefined, groupBy: undefined })}>
            {label(key)}
          </Button>
        ))}
      </nav>
      <div className="flex flex-wrap items-start gap-2 text-sm">
        <div className="w-full sm:w-64">
          <CountryMultiSelect placeholder={label('allCountries')} value={countries} maxSelected={20} minPopoverWidth={240}
                              onChange={codes => change({ country: codes.join(',') })} />
          {countries.length >= 20 && <p className="mt-1 text-xs">{label('limit')}</p>}
        </div>
        {tab === 'concentration' && <select className={styles.select} aria-label={label('group')} value={group}
                                             onChange={e => change({ groupBy: e.target.value })}>
          {dimensions.map(key => <option key={key} value={key}>{label(key)}</option>)}
        </select>}
        {tab !== 'density' && <select className={styles.select} aria-label={label('sort')} value={sortBy}
                                      onChange={e => change({ sortBy: e.target.value })}>
          {(detail ? sorts : sorts.slice(0, 2)).map(key => <option key={key} value={key}>{label(key)} ↓</option>)}
        </select>}
        {detail && <Input className="h-10 min-w-48 flex-1" type="search" value={search} placeholder={label('search')}
                          aria-label={label('search')} onChange={e => change({ q: e.target.value }, true)} />}
        <Button variant="outline" onClick={() => change({ country: undefined, asn: undefined, provider: undefined,
          q: undefined, size: undefined, sortBy: undefined, groupBy: undefined })}><RotateCcw />{label('reset')}</Button>
        {asn && <Button variant="secondary" onClick={() => change({ asn: undefined })}>AS{asn}<X /></Button>}
        {provider && <Button className="max-w-full whitespace-normal wrap-anywhere" variant="secondary" onClick={() => change({ provider: undefined })}>
          {provider === 'unknown' ? label('unknown') : providerName ?? provider}<X />
        </Button>}
      </div>
    </>
  );
}

function Retry({ retry, provider = false }: { retry: () => void; provider?: boolean }) {
  const { t } = useSiteContext();
  return <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
    {t(provider ? 'hosting.unavailable' : 'general.server-error')}
    <Button variant="outline" onClick={retry}>{t('general.retry')}</Button>
  </div>;
}

export default function Hosting() {
  const ctx = useSiteContext();
  const { label, time } = hostingFormat(ctx);
  const controls = useRef<HTMLDivElement>(null);
  const [params, setParams] = useSearchParams();
  const state = hostingState(params);
  const { tab, metric, group } = state;
  const { breakdown, summary } = useHosting(state);
  const { data } = breakdown;
  const change: Change = (values, replace = false) => {
    const next = new URLSearchParams(params);
    next.delete('page');
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, String(value));
    }
    if (values.tab && controls.current && controls.current.getBoundingClientRect().top < 0) {
      controls.current.scrollIntoView({ block: 'start' });
    }
    setParams(next, { replace, preventScrollReset: true });
  };
  const unavailable = data && !data.providersAvailable;
  return (
    <ModelPage model={hostingModel(ctx)} top={<StatsNav />} showAd={false}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <Help term="asn" /><Help term="subnet" />
        {data && <span className="ml-auto">{label('updated')} · {time(data.snapshotAt)}</span>}
      </div>
      <div ref={controls} className="scroll-mt-16 space-y-3">
        <Filters state={state} change={change} providerName={data?.items[0]?.providerName} />
      </div>
      {group === 'provider' && <p className="text-xs leading-5 text-muted-foreground">{label('estimate')}</p>}
      {['ip', 'asn', 'subnet'].includes(tab) && <p className="text-xs leading-5 text-muted-foreground">{label('networkNote')}</p>}
      {unavailable && <Retry provider retry={() => {
        breakdown.retry();
        if (tab === 'overview' && summary.failed) summary.retry();
      }} />}
      {breakdown.failed ? <Retry retry={breakdown.retry} provider={group === 'provider'} />
        : !data ? <Skeleton className="h-56" />
        : unavailable && (group === 'provider' || state.provider) ? null
        : !data.totals.servers ? <Card className="p-6 text-center text-sm">{label('empty')}</Card>
        : tab === 'overview' ? <>
          <Totals data={data} summary={summary.data} />
          {!unavailable && (summary.failed ? <Retry provider retry={summary.retry} />
            : summary.data ? <ProviderRanking summary={summary.data} metric={metric} change={change} />
            : <Skeleton className="h-64" />)}
        </> : tab === 'concentration' ? <Concentration data={data} metric={metric} /> : <>
          {tab === 'density' && <Density data={data} />}
          <BreakdownTable data={data} state={state} change={change} />
        </>}
    </ModelPage>
  );
}
