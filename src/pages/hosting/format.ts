import { intlLocale } from '../../i18n/intlLocale';
import type { SiteContext } from '../../site/context';

export function hostingFormat({ language, t, number }: SiteContext) {
  const locale = intlLocale(language);
  const formatter = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 });
  return {
    label: (key: string) => t('hosting.' + key),
    percent: (value: number | null) => value === null ? '—' : formatter.format(value),
    average: (value: number | null) => value === null ? '—' : number(value, 2),
    time: (snapshot: string) => new Date(snapshot).toLocaleString(locale, {
      year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short',
    }),
  };
}

export type Change = (values: Record<string, string | number | undefined>, replace?: boolean) => void;
