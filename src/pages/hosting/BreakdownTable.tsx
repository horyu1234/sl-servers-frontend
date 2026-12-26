import React, { useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight, Copy, List } from 'lucide-react';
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
    <div className="flex flex-wrap items-center">
      <span className="font-mono">{ip}</span>
      <Button variant="ghost" size="sm" onClick={copy} aria-label={t('hosting.copy') + ' · ' + ip}><Copy /></Button>
      <Button asChild variant="ghost" size="sm">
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
  const ctx = useSiteContext();
  const { number, country, t } = ctx;
  const { label, average, percent } = hostingFormat(ctx);
  const { group, size, search, sortBy } = state;
  const rows = useMemo(() => ranked(data.items, state, country), [data, group, search, sortBy, country]);
  const { pages, page, start, visible } = paginate(rows, size, state.page);
  const unknown = label('unknown');
  const network = ['ip', 'subnet', 'asn'].includes(group);
  const columns = [
    group, 'servers', 'players', ...(group === 'ip' ? [] : ['ips']),
    ...(network ? ['country', ...(group === 'asn' ? [] : ['asn']), 'organization', 'provider'] : []),
    ...(group === 'country' ? ['asnCount', 'providerCount'] : []),
    'activeServers', 'activeRate', 'emptyServers', 'playersPerServer', 'serversPerIp', 'serverShare', 'playerShare',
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

  function render(row: BreakdownItem, key: string, value: string) {
    const content = key === 'country' && row.countries.length ? (
      <span className="flex flex-wrap gap-1">
        {row.countries.map(code => <span key={code} className="inline-flex items-center gap-1">
          <CountryFlag isoCode={code} />{code ? country(code) : unknown}
        </span>)}
      </span>
    ) : value;
    if (key !== group) return content;
    if (row.id === 'unknown' && group !== 'provider') return unknown;
    if (group === 'ip') return <Address ip={row.id} />;
    if (group === 'country' || group === 'provider' || group === 'asn') {
      const target = group === 'country' ? { tab: 'provider', country: row.id }
        : { tab: 'ip', [group]: row.asn !== null && group === 'asn' ? row.asn : row.id };
      return <button className="text-left font-medium underline underline-offset-4 hover:text-primary"
                     onClick={() => change({ ...target, q: undefined })}>{content}</button>;
    }
    return content;
  }

  return (
    <Card ref={tableTop} className="min-w-0 scroll-mt-16 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">
        <h2 className="font-semibold">{label(group)} · {number(rows.length)}</h2>
        <CsvButton name={group} rows={exportRows} disabled={!rows.length} />
      </div>
      {!rows.length ? <p className="p-4">{label('empty')}</p> : <>
        <div className="overflow-x-auto">
          <table className={styles.table}>
            <thead><tr><th>#</th>{columns.map(key => <th key={key}>{header(key)}</th>)}</tr></thead>
            <tbody>{visible.map((row, index) => {
              const values = cells(row);
              return (
                <tr key={row.id}>
                  <td data-label="#">{number(start + index + 1)}</td>
                  {columns.map(key => <td key={key} data-field={key} data-label={header(key)} className={key === sortBy ? 'font-semibold' : ''}>
                    {render(row, key, values[key])}
                  </td>)}
                </tr>
              );
            })}</tbody>
          </table>
        </div>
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
