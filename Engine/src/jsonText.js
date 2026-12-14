import _ from 'lodash';

// Engine 27. Unformatted locators retain their original scalar semantics.
export function jsonText(value, parameters) {
  const format = parameters?.format;
  if (format === 'isoDate') {
    const { year, month, day } = value ?? {};
    if (![year, month, day].every(Number.isInteger) || year < 1000 || year > 9999 ||
        month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return '';
    return [year, month, day].map(n => String(n).padStart(2, '0')).join('-');
  }
  if (format !== 'list' && format !== 'mappedList') return value;
  if (!Array.isArray(value)) return '';

  const result = new Set();
  for (const item of value) {
    if (parameters.containsPath) {
      const [array, field] = parameters.containsPath.split('.*.');
      const entries = _.get(item, array);
      if (!Array.isArray(entries) || !entries.some(entry => _.get(entry, field) === parameters.contains)) continue;
    }
    const raw = _.get(item, parameters.field);
    if (typeof raw !== 'string') continue;
    let text = raw.trim();
    if (format === 'mappedList') {
      const key = text.toLowerCase();
      if (!Object.hasOwn(parameters, 'map.' + key)) continue;
      text = parameters['map.' + key];
    }
    if (text) result.add(text);
  }
  return [...result].join(', ');
}
