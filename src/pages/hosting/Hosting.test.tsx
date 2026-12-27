import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import i18n from '../../i18n/i18n';
import { getHostingBreakdownAPI, getHostingStatsAPI } from '../../lib/api/stats';
import { apiResponse } from '../../testUtils';
import { breakdown, item, metrics } from './testData';
import Hosting from './Hosting';

vi.mock('../../lib/api/stats', () => ({ getHostingBreakdownAPI: vi.fn(), getHostingStatsAPI: vi.fn() }));
vi.mock('../../components/stats/CountryMultiSelect', () => ({ CountryMultiSelect: () => null }));

function Location() {
  return <output>{useLocation().search}</output>;
}

function visit(query: string) {
  return render(<MemoryRouter initialEntries={['/hosting?' + query]}><Hosting /><Location /></MemoryRouter>);
}

beforeEach(async () => {
  await act(() => i18n.changeLanguage('en-US'));
  vi.mocked(getHostingBreakdownAPI).mockResolvedValue(apiResponse(breakdown));
});

afterEach(() => vi.resetAllMocks());

it.each([
  ['provider', 'Example Hosting', 'provider', 'example'],
  ['asn', 'AS64500', 'asn', 64500],
])('drills from %s to filtered IPs and keeps the countries', async (tab, label, key, value) => {
  vi.mocked(getHostingBreakdownAPI).mockResolvedValueOnce(apiResponse({ ...breakdown, items: [item(String(value))] }));
  visit('tab=' + tab + '&country=KR,JP');
  fireEvent.click(await screen.findByRole('button', { name: label }));
  expect(await screen.findByText('2001:db8::1234')).toBeInTheDocument();
  expect(getHostingBreakdownAPI).toHaveBeenLastCalledWith({ groupBy: 'ip', country: 'JP,KR', [key]: value });
  expect(screen.getByRole('status').textContent).toContain('tab=ip');
  expect(screen.getByRole('link', { name: 'Server list · 2001:db8::1234' })).toHaveAttribute('href', '/?search=2001%3Adb8%3A%3A1234');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'not-found' } });
  expect(screen.getByText('No matching results.')).toBeInTheDocument();
  expect(getHostingBreakdownAPI).toHaveBeenCalledTimes(2);
  expect(getHostingStatsAPI).not.toHaveBeenCalled();
});

it('shows an error for 503, then an actual empty result on retry', async () => {
  vi.mocked(getHostingBreakdownAPI).mockRejectedValueOnce({ response: { status: 503 } })
    .mockResolvedValueOnce(apiResponse({ ...breakdown, totals: { ...metrics, servers: 0 }, items: [] }));
  visit('tab=subnet');
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.queryByText('No matching results.')).toBeNull();
  fireEvent.click(screen.getByText('Try again'));
  expect(await screen.findByText('No matching results.')).toBeInTheDocument();
});

it('retries unavailable provider rules without caching them as zero', async () => {
  vi.mocked(getHostingBreakdownAPI).mockResolvedValueOnce(apiResponse({ ...breakdown, providersAvailable: false }));
  visit('tab=ip&country=CA');
  expect(await screen.findByRole('alert')).toHaveTextContent('Provider data');
  fireEvent.click(screen.getByText('Try again'));
  expect(await screen.findByText('Example Hosting')).toBeInTheDocument();
  await waitFor(() => expect(getHostingBreakdownAPI).toHaveBeenCalledTimes(2));
});

it('loads just the overview and distinguishes other providers from unclassified servers', async () => {
  vi.mocked(getHostingStatsAPI).mockResolvedValue(apiResponse({
    snapshotAt: breakdown.snapshotAt, totals: metrics, identified: { servers: 8 }, items: [],
    other: { ...metrics, servers: 8, serverShare: 0.8 }, unknown: { ...metrics, servers: 2, serverShare: 0.2 },
  }));
  visit('sortBy=players&country=KR');
  expect(await screen.findByText('Other identified providers')).toBeInTheDocument();
  expect(screen.getByText('Unclassified')).toBeInTheDocument();
  expect(screen.getByText('80%')).toBeInTheDocument();
  expect(getHostingBreakdownAPI).toHaveBeenCalledTimes(1);
  expect(getHostingStatsAPI).toHaveBeenCalledWith({ groupBy: 'provider', country: 'KR', sortBy: 'players', limit: 10 });
  await act(() => i18n.changeLanguage('ko-KR'));
  expect(screen.getByText('기타 식별 업체')).toBeInTheDocument();
  expect(document.querySelector('link[rel=canonical]')).toHaveAttribute('href', 'https://scplist.kr/hosting');
});

it('ignores a slower response after a tab change', async () => {
  let finish = (_data: typeof breakdown) => {};
  const pending = new Promise<typeof breakdown>(resolve => { finish = resolve; });
  vi.mocked(getHostingBreakdownAPI).mockImplementationOnce(async () => apiResponse(await pending));
  visit('tab=provider&country=GB');
  fireEvent.click(screen.getByRole('button', { name: 'IP address' }));
  expect(await screen.findByText('2001:db8::1234')).toBeInTheDocument();
  await act(async () => finish({ ...breakdown, items: [item('stale-provider')] }));
  expect(screen.queryByText('stale-provider')).toBeNull();
  expect(screen.getByText('2001:db8::1234')).toBeInTheDocument();
});

it('uses a searchable service name without changing the provider attribution', async () => {
  const relay = {
    ...item('192.0.2.12', { providerCount: 0 }), asn: 64501, organization: 'Example Relay LLC', networkName: 'Relay Cloud',
    providerId: null, providerName: null,
  };
  vi.mocked(getHostingBreakdownAPI).mockResolvedValueOnce(apiResponse({ ...breakdown, items: [relay] }));
  visit('tab=ip&country=US&q=cloud');
  expect(await screen.findByText('Relay Cloud')).toBeInTheDocument();
  expect(screen.getByText('Network')).toBeInTheDocument();
  expect(screen.queryByText('Example Relay LLC')).toBeNull();
  const toggle = screen.getByRole('button', { name: /Show details/ });
  fireEvent.click(toggle);
  expect(screen.getByText('Example Relay LLC')).toBeInTheDocument();
  expect(screen.getByText('Unclassified')).toBeInTheDocument();
  expect(screen.getByText('Empty servers')).toBeInTheDocument();
  fireEvent.click(toggle);
  expect(screen.queryByText('Empty servers')).toBeNull();
});

it('shows networks behind the unknown group and preserves that filter when drilling into IPs', async () => {
  const unknown = { ...item('unknown', { providerCount: 0 }), providerId: null, providerName: null };
  vi.mocked(getHostingBreakdownAPI)
    .mockResolvedValueOnce(apiResponse({ ...breakdown, items: [unknown] }))
    .mockResolvedValueOnce(apiResponse({ ...breakdown, items: [{ ...unknown, id: 'as64500' }] }));
  visit('tab=provider&country=SE');
  fireEvent.click(await screen.findByText('View unclassified networks'));
  expect(await screen.findByText('Example Networks')).toBeInTheDocument();
  expect(getHostingBreakdownAPI).toHaveBeenLastCalledWith({ groupBy: 'asn', country: 'SE', provider: 'unknown' });
  fireEvent.click(screen.getByRole('button', { name: 'AS64500' }));
  expect(await screen.findByText('2001:db8::1234')).toBeInTheDocument();
  expect(getHostingBreakdownAPI).toHaveBeenLastCalledWith({ groupBy: 'ip', country: 'SE', provider: 'unknown', asn: 64500 });
});

it('sorts from the column header and keeps secondary numbers in the expanded row', async () => {
  vi.mocked(getHostingBreakdownAPI).mockResolvedValueOnce(apiResponse({
    ...breakdown, items: [item('192.0.2.1', { players: 0 }), item('192.0.2.2', { servers: 1 })],
  }));
  visit('tab=ip&country=FI');
  await screen.findByText('192.0.2.1');
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('192.0.2.1');
  fireEvent.click(screen.getByRole('button', { name: 'Players' }));
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('192.0.2.2');
  expect(getHostingBreakdownAPI).toHaveBeenCalledTimes(1);
});

it('shows the provider name once and keeps the original network organization searchable', async () => {
  const row = item('as64500');
  const name = 'Example Hosting';
  const network = { ...row, name, networkName: name, providerName: name };
  vi.mocked(getHostingBreakdownAPI).mockResolvedValueOnce(apiResponse({ ...breakdown, items: [network] }));
  visit('tab=asn&country=KR&q=Networks');
  expect(await screen.findByText(name)).toBeInTheDocument();
  expect(screen.getByText('Example Networks')).toBeInTheDocument();
  expect(screen.queryByText('Network')).toBeNull();
});
