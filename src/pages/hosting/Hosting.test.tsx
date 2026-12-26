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
