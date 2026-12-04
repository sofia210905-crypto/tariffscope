import type { Period, Tariff } from '../types';

const rub = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

export const formatRub = (value: number) => `${rub.format(value)} ₽`;
export const formatNumber = (value: number) => num.format(value);

export function periodLabel(period: Period): string {
  if (period === 'month') return 'в месяц';
  if (period === 'day') return 'в сутки';
  const days = Number(period.replace('d', ''));
  if (days === 30) return 'за 30 дней';
  if (days >= 90 && days % 30 === 0) {
    const months = days / 30;
    return `за ${months} ${plural(months, 'месяц', 'месяца', 'месяцев')}`;
  }
  return `за ${days} ${plural(days, 'день', 'дня', 'дней')}`;
}

export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function formatInternet(t: Tariff): string {
  if (t.internetUnlimited) return 'Безлимит';
  if (t.internetGb == null || t.internetGb === 0) return '—';
  if (t.internetGb < 1) return `${Math.round(t.internetGb * 1024)} МБ`;
  return `${formatNumber(t.internetGb)} ГБ`;
}

/** short — без слова «мин» (в карточке оно уже есть в подписи). */
export function formatMinutes(t: Tariff, short = false): string {
  if (t.minutesUnlimited) return 'Безлимит';
  if (t.minutes == null || t.minutes === 0) return '—';
  return `${formatNumber(t.minutes)}${short ? '' : ' мин'}`;
}

/** short — без слова «SMS» (в карточке оно уже есть в подписи). */
export function formatSms(t: Tariff, short = false): string {
  if (t.smsUnlimited) return 'Безлимит';
  if (t.sms == null || t.sms === 0) return '—';
  const unit = short ? '' : ' SMS';
  if (t.sms >= 1_000_000) return `${formatNumber(t.sms / 1_000_000)} млн${unit}`;
  return `${formatNumber(t.sms)}${unit}`;
}

/** Цена за 1 ГБ в месяц; null — если считать бессмысленно (безлимит или нет пакета). */
export function pricePerGb(t: Tariff): number | null {
  if (t.internetUnlimited || !t.internetGb || t.priceMonthly <= 0) return null;
  return t.priceMonthly / t.internetGb;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}
