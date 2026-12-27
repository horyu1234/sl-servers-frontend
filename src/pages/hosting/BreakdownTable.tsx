import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Copy, List } from 'lucide-react';
import { toast } from 'sonner';
import { CountryFlag } from '../../components/server/CountryFlag';
import { LocaleLink } from '../../components/shell/LocaleLink';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { paginate, ranked, ratio, sizes, type HostingState } from '../../lib/hosting';
import { useSiteContext } from '../../lib/hooks/useSiteContext';
import { pathOf } from '../../site/routes';
import type { BreakdownItem, HostingBreakdown } from '../../types/api';
import { CsvButton } from './CsvButton';
import { hostingFormat, type Change } from './format';
import styles from './Hosting.module.css';

function Address({ ip }: { ip: string }) {
  const { t } = useSiteContext();
  async function copy() {
    try {
      await navigator.clipboard.writeText(ip);
      toast.success(t('hosting.copied'));
    } catch {
      toast.error(t('hosting.copyError'));
    }
  }
  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className="truncate font-mono" title={ip}>{ip}</span>
      <Button variant="ghost" size="sm" className="size-7 p-0" onClick={copy} aria-label={t('hosting.copy') + ' · ' + ip}><Copy /></Button>
      <Button asChild variant="ghost" size="sm" className="size-7 p-0">
        <LocaleLink to={pathOf('list') + '?search=' + encodeURIComponent(ip)} aria-label={t('navbar.server-list') + ' · ' + ip} title={t('navbar.server-list')}>
          <List />
        </LocaleLink>
      </Button>
    </div>
  );
}

interface Props {
  data: HostingBreakdown;
  state: HostingState;
  change: Change;
}

export function BreakdownTable({ data, state, change }: Props) {
  const tableTop = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState<string>();
  const ctx = useSiteContext();
  const { number, country, t } = ctx;
  const { label, average, percent } = hostingFormat(ctx);
  const { group, size, search, sortBy } = state;
  const rows = useMemo(() => ranked(data.items, state, country), [data, group, search, sortBy, country]);
  const { pages, page, start, visible } = paginate(rows, size, state.page);
  const unknown = label('unknown');
  const network = ['ip', 'subnet', 'asn'].includes(group);
  const metrics = ['servers', 'players', ...(group === 'ip' ? [] : ['ips']), 'activeServers'];
  const notes: Record<string, string> = { servers: 'serverShare', players: 'playerShare', activeServers: 'activeRate' };
  const columns = [
    group, ...metrics,
    ...(network ? ['country', ...(group === 'asn' ? [] : ['asn']), 'organization', 'network', 'provider'] : []),
    ...(group === 'country' ? ['asnCount', 'providerCount'] : []),
    'activeRate', 'emptyServers', 'playersPerServer', 'serversPerIp', 'serverShare', 'playerShare',
    ...(data.totals.unparsedServers ? ['unparsedServers'] : []),
  ];

  function cells(row: BreakdownItem): Record<string, string> {
    const m = row.metrics;
    const missing = (count: number) => count ? label('mixed') : unknown;
    return {
      ip: row.id === 'unknown' ? unknown : row.id,
      subnet: row.id === 'unknown' ? unknown : row.id,
      density: row.id === 'unknown' ? unknown : number(Number(row.id)),
      provider: !data.providersAvailable ? '—' : row.providerName ?? (group === 'provider' && row.id !== 'unknown' ? row.name : missing(m.providerCount)),
      country: row.countries.filter(Boolean).map(country).join(', ') || unknown,
      asn: row.asn === null ? missing(m.asnCount) : 'AS' + row.asn,
      network: row.networkName ?? row.organization ?? missing(m.asnCount),
      organization: row.organization ?? (group === 'asn' && row.asn !== null ? row.name : missing(m.asnCount)),
      servers: number(m.servers), players: number(m.players), ips: number(m.ips),
      asnCount: number(m.asnCount), providerCount: data.providersAvailable ? number(m.providerCount) : '—',
      activeServers: number(m.activeServers), activeRate: percent(ratio(m.activeServers, m.servers)),
      emptyServers: number(m.emptyServers), unparsedServers: number(m.unparsedServers),
      playersPerServer: average(m.playersPerServer), serversPerIp: average(m.serversPerIp),
      serverShare: percent(m.serverShare), playerShare: percent(m.playerShare),
    };
  }

  const header = (key: string) => label(key === 'density' ? 'perIp' : key);

  function movePage(page: number) {
    change({ page });
    tableTop.current?.scrollIntoView({ block: 'start' });
  }

  function exportRows() {
    return [['#', ...columns.map(header)], ...rows.map((row, index) => {
      const values = cells(row);
      return [String(index + 1), ...columns.map(key => values[key])];
    })];
  }

  function identity(row: BreakdownItem, values: Record<string, string>) {
    const unclassified = row.id === 'unknown';
    const provider = data.providersAvailable && row.providerName;
    const name = network ? provider || values.network : values[group];
    const asn = row.asn;
    const code = row.countries[0];
    const flag = code && <CountryFlag isoCode={code} className="shrink-0" />;
    const primary = (
      <span className="flex min-w-0 items-center gap-2">
        {group === 'country' && flag}
        <span className={styles.name} title={name}>{name}</span>
        {network && !provider && row.asn !== null &&
          <span className={styles.badge}>{label('network')}</span>}
      </span>
    );
    if (group === 'country' || group === 'provider') {
      if (unclassified && group === 'country') return primary;
      const target = group === 'country' ? { tab: 'provider', country: row.id } : { tab: 'ip', provider: row.id };
      return <button className={styles.link} onClick={() => change({ ...target, q: undefined })}>{primary}</button>;
    }
    if (!network) return primary;
    return (
      <>
        {primary}
        <div className={styles.secondary}>
          {flag}
          {row.countries.length > 1 && <span title={values.country}>+{number(row.countries.length - 1)}</span>}
          {unclassified && name !== unknown && <span>{unknown}</span>}
          {group === 'ip' && !unclassified && <Address ip={row.id} />}
          {group === 'subnet' && !unclassified && <span className="truncate font-mono" title={values.subnet}>{values.subnet}</span>}
          {group === 'asn' && asn !== null && <>
            <button className={styles.link} onClick={() => change({ tab: 'ip', asn, q: undefined })}>
              {values.asn}
            </button>
            {values.organization !== name && <span className="truncate" title={values.organization}>{values.organization}</span>}
          </>}
          {group === 'ip' && row.asn !== null && <span className="hidden shrink-0 lg:inline">{values.asn}</span>}
        </div>
      </>
    );
  }

  return (
    <Card ref={tableTop} className="min-w-0 scroll-mt-16 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">
        <h2 className="font-semibold">{label(group)} · {number(rows.length)}</h2>
        {group === 'provider' && data.items.some(row => row.id === 'unknown') &&
          <button className="ml-auto mr-3 text-sm underline underline-offset-4 hover:text-primary"
                  onClick={() => change({ tab: 'asn', provider: 'unknown', q: undefined })}>
            {label('unknownNetworks')}
          </button>}
        <CsvButton name={group} rows={exportRows} disabled={!rows.length} />
      </div>
      {!rows.length ? <p className="p-4">{label('empty')}</p> : <>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.rank}>#</th>
              <th className={styles.identity}>{network ? label('identity') : header(group)}</th>
              {metrics.map(key => (
                <th key={key} className={styles.metric} aria-sort={sortBy === key && group !== 'density' ? 'descending' : undefined}>
                  {group === 'density' ? header(key) : (
                    <button onClick={() => change({ sortBy: key })}>
                      {header(key)}{sortBy === key && ' ↓'}
                    </button>
                  )}
                  {notes[key] && <small>{header(notes[key])}</small>}
                </th>
              ))}
              <th className={styles.toggle}><span className="sr-only">{label('details')}</span></th>
            </tr>
          </thead>
          <tbody>{visible.map((row, index) => {
            const values = cells(row);
            const id = group + '-' + row.id;
            const open = expanded === id;
            const title = values[group];
            return (
              <React.Fragment key={id}>
                <tr className={styles.summary} data-count={metrics.length} data-open={open}>
                  <td className={styles.rank}>{number(start + index + 1)}</td>
                  <td className={styles.identity}>{identity(row, values)}</td>
                  {metrics.map(key => (
                    <td key={key} className={styles.metric} data-label={header(key)} data-selected={group !== 'density' && sortBy === key}>
                      <strong>{values[key]}</strong>
                      {notes[key] && <small title={header(notes[key])}>{values[notes[key]]}</small>}
                    </td>
                  ))}
                  <td className={styles.toggle}>
                    <Button variant="ghost" size="icon" className="size-9" aria-expanded={open}
                            aria-label={label(open ? 'collapse' : 'details') + ' · ' + title}
                            onClick={() => setExpanded(open ? undefined : id)}>
                      <ChevronDown className={open ? 'rotate-180' : ''} />
                    </Button>
                  </td>
                </tr>
                {open && <tr className={styles.details}>
                  <td colSpan={metrics.length + 3}>
                    <dl>
                      {columns.filter(key => !metrics.includes(key) && (key !== 'network' || values.network !== values.organization)).map(key => (
                        <div key={key}>
                          <dt>{header(key)}</dt>
                          <dd>{values[key]}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-3 text-xs text-muted-foreground">{label('activeNote')}</p>
                  </td>
                </tr>}
              </React.Fragment>
            );
          })}</tbody>
        </table>
        <div className="flex flex-wrap items-center justify-end gap-2 p-3 text-sm">
          <label className="mr-auto">{label('size')} <select className={styles.select} value={size} onChange={e => change({ size: e.target.value })}>
            {sizes.map(n => <option key={n} value={n}>{number(n)}</option>)}
          </select></label>
          <Button size="sm" variant="outline" disabled={page === 1} onClick={() => movePage(page - 1)} aria-label={t('hosting.previous')}><ChevronLeft /></Button>
          {number(page)} / {number(pages)}
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => movePage(page + 1)} aria-label={t('hosting.next')}><ChevronRight /></Button>
        </div>
      </>}
    </Card>
  );
}
