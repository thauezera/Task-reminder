export const ONE_HOUR_MS = 60 * 60 * 1000;
const ISO_8601_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?$/;

export function toIso(value) {
  return new Date(value).toISOString();
}

export function isValidDate(value) {
  if (typeof value !== 'string' || !ISO_8601_REGEX.test(value)) {
    return false;
  }
  const d = new Date(value);
  return !Number.isNaN(d.getTime());
}

export function computeReminderAt(dueAtIso) {
  return new Date(new Date(dueAtIso).getTime() - ONE_HOUR_MS).toISOString();
}

export function nowIso() {
  return new Date().toISOString();
}
