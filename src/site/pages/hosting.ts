import type { HostingStatsResponse } from '../../types/api';
import type { SiteContext } from '../context';
import { withSiteName } from '../head';
import { homeCrumb, type PageModel } from '../pageModel';
import { pathOf } from '../routes';

export function hostingModel(ctx: SiteContext, summary?: HostingStatsResponse): PageModel {
  const { t, number } = ctx;
  const heading = t('hosting.title');
  return {
    title: withSiteName(heading),
    heading,
    description: t('hosting.description'),
    intro: [t('hosting.intro')],
    breadcrumbs: [homeCrumb(ctx), { text: t('navbar.all-stats'), href: pathOf('stats') }, { text: heading }],
    tiles: summary ? [
      { label: t('hosting.servers'), value: number(summary.totals.servers) },
      { label: t('hosting.players'), value: number(summary.totals.players) },
      { label: t('hosting.providerCount'), value: number(summary.groupCount) },
    ] : [],
    sections: [],
  };
}
