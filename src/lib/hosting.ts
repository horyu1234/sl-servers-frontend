import type { BreakdownItem, BreakdownQuery, HostingBreakdown, HostingQuery } from '../types/api';

export type Metric = HostingQuery['sortBy'];
export type Group = BreakdownQuery['groupBy'];
export type Tab = Group | 'overview' | 'concentration';
export const tabs: Tab[] = ['overview', 'provider', 'asn', 'ip', 'country', 'subnet', 'density', 'concentration'];
export const sizes = [10, 25, 50, 100];
export const sorts: BreakdownQuery['sortBy'][] = ['servers', 'players', 'ips', 'activeServers'];
export const dimensions: Group[] = ['ip', 'asn', 'provider'];

export function hostingState(params: URLSearchParams) {
  const tab = tabs.find(value => value === params.get('tab')) ?? 'overview';
  const dimension = dimensions.find(value => value === params.get('groupBy')) ?? 'ip';
  const group: Group = tab === 'overview' ? 'country' : tab === 'concentration' ? dimension : tab;
  const codes = (params.get('country') ?? '').toUpperCase().split(',').map(s => s.trim()).filter(s => /^[A-Z]{2}$/.test(s));
  const countries = [...new Set(codes)].slice(0, 20).sort();
  const asn = (params.get('asn') ?? '').replace(/^as/i, '');
  const provider = params.get('provider') ?? '';
  const simple = tab === 'overview' || tab === 'concentration' || tab === 'density';
  const options = simple ? sorts.slice(0, 2) : sorts;
  const sortBy = options.find(value => value === params.get('sortBy')) ?? 'servers';
  const page = Number(params.get('page'));
  const metric: Metric = sortBy === 'players' ? 'players' : 'servers';
  return {
    tab, group, countries, sortBy,
    metric,
    asn: tab === 'ip' && /^\d+$/.test(asn) && +asn > 0 && +asn <= 4294967295 ? +asn : undefined,
    provider: (tab === 'ip' || (tab === 'asn' && provider === 'unknown')) && /^[a-z0-9-]{1,80}$/.test(provider) ? provider : undefined,
    search: simple ? '' : params.get('q') ?? '',
    size: sizes.find(n => n === Number(params.get('size'))) ?? 25,
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

export type HostingState = ReturnType<typeof hostingState>;

export function ratio(value: number, total: number) {
  return total ? value / total : null;
}

// Public network brands for ASNs registered under other names. Display only:
// never treat a relay, mitigation service or ISP as an identified provider.
const networkNames = new Map<number, string>([
  [214243, 'Packets-Decreaser.NET'], // https://ipinfo.io/AS214243
  [400519, 'playit.gg'], // https://ipinfo.io/AS400519
  [13335, 'Cloudflare'],
  [202520, 'SkyPass Solutions'],
  [56041, 'China Mobile'],
  [56046, 'China Mobile'],
]);

export function networkName(row: BreakdownItem) {
  if (row.asn === null) return row.organization;
  return networkNames.get(row.asn) ?? row.organization ?? 'AS' + row.asn;
}

export function ranked(items: BreakdownItem[], { group, sortBy, search }: HostingState, country: (code: string) => string) {
  const needle = search.trim().toLowerCase();
  const matches = items.filter(row => !needle || [
    row.id, row.name, networkName(row), row.organization, row.providerId, row.providerName, row.asn && 'AS' + row.asn,
    ...row.countries.map(country),
  ].join(' ').toLowerCase().includes(needle));
  return matches.sort((a, b) => {
    if (group === 'density') {
      const order = (id: string) => id === 'unknown' ? Infinity : Number(id);
      return order(a.id) - order(b.id);
    }
    return b.metrics[sortBy] - a.metrics[sortBy] || a.id.localeCompare(b.id);
  });
}

export function paginate<T>(rows: T[], size: number, requested: number) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(pages, requested);
  const start = (page - 1) * size;
  return { pages, page, start, visible: rows.slice(start, start + size) };
}

export function concentration({ items, totals }: HostingBreakdown, metric: Metric) {
  const values = items.filter(row => row.id !== 'unknown').map(row => row.metrics[metric]).sort((a, b) => b - a);
  const total = totals[metric];
  let sum = 0;
  const cumulative = values.map(value => sum += value);
  return {
    shares: [1, 3, 5, 10].map(n => ({ n, share: ratio(cumulative[Math.min(n, values.length) - 1] ?? 0, total) })),
    thresholds: [50, 80, 90].map(percent => ({
      percent,
      count: total ? cumulative.findIndex(value => value * 100 >= total * percent) + 1 || null : null,
    })),
  };
}

// Density groups partition the known IPs, unlike countries and networks.
export function density(items: BreakdownItem[]) {
  const buckets = [0, 0, 0, 0, 0];
  const split = [{ servers: 0, players: 0 }, { servers: 0, players: 0 }];
  for (const { id, metrics } of items) {
    if (id === 'unknown') continue;
    buckets[Math.min(5, Number(id)) - 1] += metrics.ips;
    const target = split[id === '1' ? 0 : 1];
    target.servers += metrics.servers;
    target.players += metrics.players;
  }
  return { buckets, split };
}

export function hostingCsv(rows: string[][]) {
  const escape = (text: string) => {
    const value = /^[\s\u0000-\u001f]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(text) ? "'" + text : text;
    return '"' + value.replaceAll('"', '""') + '"';
  };
  return '\uFEFF' + rows.map(row => row.map(escape).join(',')).join('\r\n');
}
