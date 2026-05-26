export const ONE_HOUR_MS = 60 * 60 * 1000;

export function toIso(value) {
  return new Date(value).toISOString();
}

export function isValidDate(value) {
  const d = new Date(value);
  return !Number.isNaN(d.getTime());
}

export function computeReminderAt(dueAtIso) {
  return new Date(new Date(dueAtIso).getTime() - ONE_HOUR_MS).toISOString();
}

export function nowIso() {
  return new Date().toISOString();
}
