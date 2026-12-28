let activeStoreTimeZone = 'Africa/Cairo';

export function setActiveStoreTimeZone(tz?: string | null): void {
  if (tz && tz.trim()) activeStoreTimeZone = tz.trim();
}

export function getActiveStoreTimeZone(): string {
  return activeStoreTimeZone;
}

/** تاريخ اليوم بتوقيت المتجر (YYYY-MM-DD)، أو قبله/بعده بعدد أيام. */
export function storeDay(offsetDays = 0): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: activeStoreTimeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return addDays(today, offsetDays);
}

function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** بداية اليوم بتوقيت المتجر */
function storeDayStart(day: string): number {
  const target = Date.parse(`${day}T00:00:00Z`);
  const shown = (ms: number): number => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: activeStoreTimeZone, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return Date.UTC(+p['year'], +p['month'] - 1, +p['day'], +p['hour'], +p['minute'], +p['second']);
  };
  // مرتين عشان يوم تغيير التوقيت الصيفي
  let ms = target - (shown(target) - target);
  ms = target - (shown(ms) - ms);
  return ms;
}

/** من أول يوم لآخر يوم كاملين بتوقيت المتجر، جاهزين للإرسال للسيرفر. */
export function storeDayRange(fromDay: string, toDay = fromDay): { from: string; to: string } {
  const [a, b] = fromDay <= toDay ? [fromDay, toDay] : [toDay, fromDay];
  return { from: new Date(storeDayStart(a)).toISOString(), to: new Date(storeDayStart(addDays(b, 1)) - 1).toISOString() };
}

/**
 * Returns Egypt's current UTC offset formatted for Angular DatePipe (e.g. "+0200" in winter, "+0300" in summer DST).
 * Uses IANA timezone "Africa/Cairo" when supported, with a fallback implementing Egypt's DST law
 * (last Friday of April -> last Friday of October).
 */
export function getEgyptUtcOffset(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Cairo',
      timeZoneName: 'shortOffset'
    }).formatToParts(date);
    const tzName = parts.find(p => p.type === 'timeZoneName')?.value ?? '';
    const m = tzName.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    if (m) {
      const sign = m[1];
      const hh = m[2].padStart(2, '0');
      const mm = (m[3] ?? '00').padStart(2, '0');
      return `${sign}${hh}${mm}`;
    }
  } catch { /* fallback below */ }

  // Fallback: Egypt DST runs from the last Friday of April 00:00 until the last Friday of October 00:00 (UTC+2 -> UTC+3)
  const lastFridayUtc = (year: number, monthIndex: number): number => {
    const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
    const diff = (lastDay.getUTCDay() - 5 + 7) % 7;
    return Date.UTC(year, monthIndex, lastDay.getUTCDate() - diff, 0, 0, 0);
  };
  const y = date.getUTCFullYear();
  const dstStart = lastFridayUtc(y, 3) - 2 * 3600_000; // 00:00 EET (UTC+2)
  const dstEnd = lastFridayUtc(y, 9) - 3 * 3600_000;   // 00:00 EEST (UTC+3)
  const ms = date.getTime();
  return ms >= dstStart && ms < dstEnd ? '+0300' : '+0200';
}

/**
 * Safely parses a date string from the backend into a Date object.
 * Because backend stores timestamps in UTC, any ISO string lacking timezone info
 * (e.g. "2026-10-09T22:15:00") is treated as UTC by appending 'Z'
 * so that the browser does not interpret it as local time and shift it by hours.
 */
export function parseUtcDate(val: string | Date | null | undefined): Date {
  if (!val) return new Date();
  if (val instanceof Date) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return new Date();
    // If it has no 'Z' and no timezone offset like +02:00 or -05:00, append 'Z'
    if (!trimmed.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(trimmed)) {
      return new Date(trimmed + 'Z');
    }
    return new Date(trimmed);
  }
  return new Date(val);
}

/**
 * Formats a UTC date string into Egypt local time (e.g. "01:15 ص").
 */
export function formatEgyptTime(val: string | Date | null | undefined, timeZone?: string): string {
  if (!val) return '';
  try {
    const d = parseUtcDate(val);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || activeStoreTimeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).formatToParts(d);

    const get = (type: string) => parts.find(p => p.type === type)?.value || '';
    const dayPeriod = get('dayPeriod') === 'PM' ? 'م' : 'ص';
    return `${get('hour')}:${get('minute')} ${dayPeriod}`;
  } catch {
    return String(val);
  }
}

/**
 * Formats a UTC date string into Egypt local time with seconds (e.g. "01:15:30 ص").
 */
export function formatEgyptTimeWithSeconds(val: string | Date | null | undefined, timeZone?: string): string {
  if (!val) return '';
  try {
    const d = parseUtcDate(val);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || activeStoreTimeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).formatToParts(d);

    const get = (type: string) => parts.find(p => p.type === type)?.value || '';
    const dayPeriod = get('dayPeriod') === 'PM' ? 'م' : 'ص';
    return `${get('hour')}:${get('minute')}:${get('second')} ${dayPeriod}`;
  } catch {
    return String(val);
  }
}

/**
 * Formats a date into a localized Egyptian date and time (e.g. "2026-10-19 01:15 ص").
 */
export function formatEgyptDateTime(val: string | Date | null | undefined, timeZone?: string): string {
  if (!val) return '';
  try {
    const d = parseUtcDate(val);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || activeStoreTimeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).formatToParts(d);

    const get = (type: string) => parts.find(p => p.type === type)?.value || '';
    const dayPeriod = get('dayPeriod') === 'PM' ? 'م' : 'ص';
    return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')} ${dayPeriod}`;
  } catch {
    return String(val);
  }
}

/**
 * Formats a date into a localized Egyptian date (e.g. "2026-10-19").
 */
export function formatEgyptDate(val: string | Date | null | undefined, timeZone?: string): string {
  if (!val) return '';
  try {
    const d = parseUtcDate(val);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || activeStoreTimeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);

    const get = (type: string) => parts.find(p => p.type === type)?.value || '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return String(val);
  }
}

/**
 * Formats elapsed time into localized Arabic units:
 * دقائق، ساعات، أيام، أسابيع، أشهر، سنين.
 */
export function formatElapsedTime(val: string | Date | null | undefined, baseDate?: Date): string {
  if (!val) return '';
  const now = (baseDate ?? new Date()).getTime();
  const created = parseUtcDate(val).getTime();
  const diffSec = Math.max(0, Math.floor((now - created) / 1000));

  if (diffSec < 60) {
    return 'الآن (<1 د)';
  }

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `${diffMin} دقيقة`;
  }

  const diffHours = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (diffHours < 24) {
    return remMin > 0 ? `${diffHours}س ${remMin}د` : `${diffHours} ساعة`;
  }

  const diffDays = Math.floor(diffHours / 24);
  const remHours = diffHours % 24;
  if (diffDays < 7) {
    if (diffDays === 1) {
      return remHours > 0 ? `منذ يوم و${remHours}س` : `منذ يوم`;
    }
    if (diffDays === 2) {
      return remHours > 0 ? `منذ يومين و${remHours}س` : `منذ يومين`;
    }
    return `منذ ${diffDays} أيام`;
  }

  const diffWeeks = Math.floor(diffDays / 7);
  if (diffDays < 30) {
    if (diffWeeks === 1) return 'منذ أسبوع';
    if (diffWeeks === 2) return 'منذ أسبوعين';
    return `منذ ${diffWeeks} أسابيع`;
  }

  const diffMonths = Math.floor(diffDays / 30);
  if (diffDays < 365) {
    if (diffMonths === 1) return 'منذ شهر';
    if (diffMonths === 2) return 'منذ شهرين';
    if (diffMonths >= 3 && diffMonths <= 10) return `منذ ${diffMonths} أشهر`;
    return `منذ ${diffMonths} شهر`;
  }

  const diffYears = Math.floor(diffDays / 365);
  if (diffYears === 1) return 'منذ سنة';
  if (diffYears === 2) return 'منذ سنتين';
  return `منذ ${diffYears} سنوات`;
}

/** "2026-12-26" بتبقى "26/12". */
export function dayLabel(date?: string | null): string {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(date ?? '');
  return m ? `${+m[2]}/${+m[1]}` : '';
}

/** "اليوم 26/12 - وردية 1": رقم الوردية بيبدأ من 1 مع كل يوم عمل. */
export function shiftLabel(s: { id: number; displayNo?: number; dayDate?: string }): string {
  const day = dayLabel(s.dayDate);
  return `${day ? `اليوم ${day} - ` : ''}وردية ${s.displayNo ?? s.id}`;
}
