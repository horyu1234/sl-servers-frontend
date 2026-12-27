import type { BreakdownItem, BreakdownMetrics, HostingBreakdown } from '../../types/api';

export const metrics: BreakdownMetrics = {
  servers: 10, players: 20, ips: 4, activeServers: 6, emptyServers: 3, unparsedServers: 1,
  activeIps: 3, multiServerIps: 2, asnCount: 1, providerCount: 1, serversPerIp: 2.5,
  playersPerServer: 2, serverShare: 1, playerShare: 1,
};

export function item(id: string, values: Partial<BreakdownMetrics> = {}): BreakdownItem {
  return {
    id, name: id, countries: ['KR'], asn: 64500, organization: 'Example Networks', networkName: 'Example Networks',
    providerId: 'example', providerName: 'Example Hosting', metrics: { ...metrics, ...values },
  };
}

export const breakdown: HostingBreakdown = {
  snapshotAt: '2026-10-01T00:00:00Z', providersAvailable: true, totals: metrics,
  query: { groupBy: 'ip', sortBy: 'servers', countries: [], asn: null, provider: null },
  items: [item('2001:db8::1234')],
};
