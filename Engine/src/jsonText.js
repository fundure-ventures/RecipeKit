import { jsonText as catalogText } from './catalogSteps.mjs';

// The portable catalog projects object fields (engine 27). Route terminal
// wildcards (engine 30) through the same alias, trimming and deduplication rules.
export function jsonText(input, locator, parameters = {}) {
  const parts = locator.split('.');
  const wildcard = parts.indexOf('*');
  if (wildcard === 0 || wildcard !== parts.lastIndexOf('*')) return '';
  if (wildcard < 0) return catalogText(input, locator, parameters);
  if (wildcard < parts.length - 1) {
    return parts[wildcard + 1] ? catalogText(input, locator, parameters) : '';
  }
  const values = catalogText(input, parts.slice(0, -1).join('.'));
  if (!Array.isArray(values)) return '';
  return catalogText({ rows: values.map(text => ({ text })) }, 'rows.*.text', parameters);
}
