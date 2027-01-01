// Keep these detail routes in sync with RecipeModels.ItemLinkReference.
// Provider prefixes select candidates. Only a complete match identifies an item.
function fragranceEdition(path) {
  if (/%2f|%5c/i.test(path)) return false;
  try {
    const parts = /^\/perfume\/([^/]+)\/([^/]+)-[1-9][0-9]*\.html\/?$/i.exec(decodeURIComponent(path));
    return !!parts && parts.slice(1).every(part =>
      /^[\p{L}\p{M}\p{N} ._~'’&+!(),:@®™-]+$/u.test(part) && /[\p{L}\p{N}]/u.test(part));
  } catch {
    return false;
  }
}

// The API always sends a header dictionary. A URL-only recipe must never apply it to a browser.
export function storesURLOnly(recipe) {
  const steps = recipe.url_steps;
  const first = steps?.[0];
  return steps?.length === 1 && first.config?.item_type === 'theater'
    && first.command === 'store' && first.input === '$INPUT'
    && first.output?.name === 'URL' && first.output.show === true;
}

export function acceptsDetail(recipe, input) {
  const steps = recipe.url_steps;
  const first = steps[0];
  const type = first.config?.item_type;
  const url = URL.canParse(input) && new URL(input);
  // Check the actual input that setInput would use before allowing a wildcard preview.
  const normalized = typeof input === 'string' ? input.replace(/\\/g, '').trim() : '';
  const restricted = host => /(^|\.)(ibdb\.com|mtishows\.(com|co\.uk|com\.au))\.*$/i.test(host);
  if ((url && restricted(url.hostname)) || (normalized !== input && URL.canParse(normalized)
      && restricted(new URL(normalized).hostname))) {
    if (!storesURLOnly(recipe)) return false;
  }
  if (!steps.some(step => Object.hasOwn(step.config ?? {}, 'item_type'))) return true;
  if (!url || recipe.list_type !== 'generic' || recipe.engine_version !== 33
      || recipe.autocomplete_steps !== null || steps.slice(1).some(step => step.config?.item_type !== undefined)
      || !/^https:\/\/[a-z0-9.-]+\//i.test(input) || /[\s\\]/.test(input)
      || !recipe.urls.some(prefix => input.toLowerCase().startsWith(prefix))) return false;

  // Match the supplied path before URL normalization can discard dot segments.
  const path = input.slice(url.origin.length).split(/[?#]/, 1)[0];
  const host = url.hostname.replace(/^www\./, '');
  switch (recipe.recipe_shortcut) {
    case 'fragranticacom':
      return type === 'perfume' && host === 'fragrantica.com' && fragranceEdition(path);
    case 'playbill':
      return type === 'theater' && host === 'playbill.com' && /^\/production\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/i.test(path);
    case 'ibdb':
      return storesURLOnly(recipe) && host === 'ibdb.com'
        && /^\/(?:broadway-show|broadway-production|tour-production)\/(?:[a-z0-9]+(?:-[a-z0-9]+)*-{1,2})?[1-9][0-9]*\/?$/i.test(path);
    case 'mtishows':
      return storesURLOnly(recipe) && host === 'mtishows.com' && /^\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/i.test(path)
        && recipe.urls.includes(url.origin + path.toLowerCase().replace(/\/$/, ''));
    default:
      return false;
  }
}
