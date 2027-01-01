// Shared by the CLI and the server. Only read JSON properties owned by the response.
function atPath(input, path) {
  for (const key of path.split(/[.[\]]+/).filter(Boolean)) {
    if (input == null || !Object.hasOwn(input, key)) return undefined;
    input = input[key];
  }
  return input;
}

export function jsonCount(input, locator) {
  const values = atPath(input, locator);
  return String(Array.isArray(values) ? values.length : 0);
}

export function regexText(input, expression) {
  const match = new RegExp(expression, 's').exec(input);
  if (!match) return input;
  return (match.slice(1).find(group => group !== undefined) || match[0]).trim();
}

export function parseJsonInput(value) {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();
  if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) {
    return value;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

// Engine 27. Only wildcard locators project lists.
export function jsonText(input, locator, parameters = {}) {
  const [path, field] = locator.split('.*.');
  const value = atPath(input, path);
  if (parameters.format === 'isoDate') {
    const { year, month, day } = value ?? {};
    if (![year, month, day].every(Number.isInteger) || year < 1000 || year > 9999 ||
        month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return '';
    return [year, month, day].map(n => String(n).padStart(2, '0')).join('-');
  }
  if (!field) return value;
  if (!Array.isArray(value)) return '';

  const names = new Map();
  for (const group of parameters.values?.split(',') ?? []) {
    const labels = group.split('|').map(label => label.trim()).filter(Boolean);
    for (const label of labels) names.set(label.toLowerCase(), labels[0]);
  }
  const result = new Set();
  for (const item of value) {
    const raw = atPath(item, field);
    if (typeof raw !== 'string') continue;
    const key = raw.trim();
    const text = parameters.values == null ? key : names.get(key.toLowerCase());
    if (text) result.add(text);
  }
  return [...result].join(', ');
}

// The reviewed catalog uses integer bounds and a final index of $COUNT - 1.
function bound(value) {
  const match = /^(\d+)(\s*-\s*1)?$/.exec(value);
  if (!match) throw new Error('Unsupported catalog loop bound');
  return Number(match[1]) - (match[2] ? 1 : 0);
}

// Run trusted, bundled steps only. The caller restricts destinations, response sizes and deadlines.
export async function executeCatalogSteps(steps, { input, region = 'US', request }) {
  if (!Array.isArray(steps) || steps.length > 64 || typeof input !== 'string' || input.length > 4096 ||
      typeof region !== 'string' || !/^[a-z]{2}$/i.test(region)) throw new Error('Invalid catalog input');
  const vars = Object.assign(Object.create(null), { INPUT: input, SYSTEM_REGION: region.toUpperCase() });
  let operations = 0, requests = 0;

  // Resolve $ID$i atomically. Never rescan provider text, the search string or GraphQL variables.
  function expand(template, index, url = false) {
    return String(template).replace(/\$([A-Z_]+)(\$i)?|\$i\b/g, (_, key, indexed) => {
      if (!key) return index;
      const name = indexed ? key + index : key;
      if (!Object.hasOwn(vars, name)) throw new Error('Unknown catalog variable');
      const value = vars[name] ?? '';
      if (typeof value === 'object') throw new Error('Invalid catalog substitution');
      return url && name === 'INPUT' ? encodeURIComponent(value) : value;
    });
  }

  for (const step of steps) {
    const { config = {}, command, output } = step;
    if (!output?.name) throw new Error('Missing catalog output');
    const loop = config.loop;
    if (loop && (loop.index !== 'i' || loop.step !== 1)) throw new Error('Unsupported catalog loop');
    const start = loop ? bound(expand(loop.from)) : 0;
    const end = loop ? bound(expand(loop.to)) : 0;
    if (start < 0 || start > 256 || end > 256 || end - start >= 256) throw new Error('Catalog loop too large');
    for (let i = start; i <= end; i++) {
      if (++operations > 1024) throw new Error('Catalog operation limit exceeded');
      const name = expand(output.name, i);
      if (!/^[A-Z_]+\d*$/.test(name)) throw new Error('Invalid catalog output');
      let value;
      switch (command) {
        case 'api_request': {
          const { method = 'GET', headers, body } = config;
          if (++requests > 2 || !['GET', 'POST'].includes(method)) throw new Error('Unsupported catalog request');
          const options = { method, headers };
          if (body != null) {
            options.body = JSON.stringify(JSON.parse(body, (_, text) =>
              typeof text === 'string' ? expand(text, i) : text));
          }
          value = await request(expand(step.url, i, true), options);
          break;
        }
        case 'json_store_text':
        case 'json_count': {
          if (!/^\$[A-Z_]+$/.test(step.input) || !Object.hasOwn(vars, step.input.slice(1)) || !step.locator) {
            throw new Error('Invalid catalog JSON reference');
          }
          const source = parseJsonInput(vars[step.input.slice(1)]);
          const locator = expand(step.locator, i);
          value = command === 'json_count' ? jsonCount(source, locator)
            : jsonText(source, locator, config.parameters);
          break;
        }
        case 'store': value = expand(step.input, i); break;
        case 'url_encode': value = encodeURIComponent(expand(step.input, i)); break;
        case 'regex': {
          const text = expand(step.input, i);
          if (text.length > 16384) throw new Error('Catalog text too large');
          value = regexText(text, step.expression);
          break;
        }
        default: throw new Error('Unsupported catalog command');
      }
      vars[name] = typeof value === 'string' ? value.trim() : value;
    }
  }
  return vars;
}
