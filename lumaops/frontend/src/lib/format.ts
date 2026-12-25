/** Dutch (Belgian) formatting in the Europe/Brussels timezone, used everywhere in the UI. */
const LOCALE = "nl-BE";
const ZONE = "Europe/Brussels";

const dateTime = new Intl.DateTimeFormat(LOCALE, { timeZone: ZONE, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dateTimeYear = new Intl.DateTimeFormat(LOCALE, { timeZone: ZONE, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const time = new Intl.DateTimeFormat(LOCALE, { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const timeSeconds = new Intl.DateTimeFormat(LOCALE, { timeZone: ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const number = new Intl.NumberFormat(LOCALE);

function parse(value?: string | number | Date | null): Date | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(value?: string | number | Date | null): string {
  const date = parse(value);
  if (!date) return "—";
  return (date.getFullYear() === new Date().getFullYear() ? dateTime : dateTimeYear).format(date);
}

export function formatTime(value?: string | number | Date | null, seconds = false): string {
  const date = parse(value);
  return date ? (seconds ? timeSeconds : time).format(date) : "—";
}

export function formatNumber(value: number): string {
  return number.format(value);
}

/** "zojuist", "4 min geleden", "over 2 u" — relative to `now`. */
export function formatRelative(value?: string | number | Date | null, now = Date.now()): string {
  const date = parse(value);
  if (!date) return "—";
  const deltaSeconds = Math.round((date.getTime() - now) / 1000);
  const abs = Math.abs(deltaSeconds);
  const future = deltaSeconds > 0;
  if (abs < 45) return future ? "zo meteen" : "zojuist";
  const minutes = Math.round(abs / 60);
  if (minutes < 60) return future ? `over ${minutes} min` : `${minutes} min geleden`;
  const hours = Math.round(abs / 3600);
  if (hours < 24) return future ? `over ${hours} u` : `${hours} u geleden`;
  return formatDateTime(date);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${formatNumber(bytes)} B`;
  if (bytes < 1_048_576) return `${new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 }).format(bytes / 1024)} KB`;
  return `${new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 }).format(bytes / 1_048_576)} MB`;
}

export function plural(count: number, one: string, many: string): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}
