import _ from 'lodash';

// One wildcard projects an object field (27) or the strings in an array (30).
export function jsonText(input, locator, parameters = {}) {
  const parts = locator.split('.');
  const wildcard = parts.indexOf('*');
  if (wildcard === 0 || wildcard !== parts.lastIndexOf('*')) return '';
  const path = wildcard < 0 ? locator : parts.slice(0, wildcard).join('.');
  const value = _.get(input, path);
  if (parameters.format === 'isoDate') {
    const { year, month, day } = value ?? {};
    if (![year, month, day].every(Number.isInteger) || year < 1000 || year > 9999 ||
        month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return '';
    return [year, month, day].map(n => String(n).padStart(2, '0')).join('-');
  }
  if (wildcard < 0) return value;
  if (!Array.isArray(value)) return '';
  const field = parts.slice(wildcard + 1).join('.');
  if (!field && wildcard !== parts.length - 1) return '';

  const names = new Map();
  for (const group of parameters.values?.split(',') ?? []) {
    const labels = group.split('|').map(label => label.trim()).filter(Boolean);
    for (const label of labels) names.set(label.toLowerCase(), labels[0]);
  }
  const result = new Set();
  for (const item of value) {
    const raw = field ? _.get(item, field) : item;
    if (typeof raw !== 'string') continue;
    const key = raw.trim();
    const text = parameters.values == null ? key : names.get(key.toLowerCase());
    if (text) result.add(text);
  }
  return [...result].join(', ');
}
