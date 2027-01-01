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

export function acceptsDetail(recipe, input) {
  const steps = recipe.url_steps;
  const first = steps[0];
  const type = first.config?.item_type;
  const url = URL.canParse(input) && new URL(input);
  // A wildcard preview must never load these sites, even for an index or an unknown slug.
  if (url && /(^|\.)(ibdb\.com|mtishows\.(com|co\.uk|com\.au))\.*$/i.test(url.hostname)) {
    if (steps.length !== 1 || first.command !== 'store' || first.input !== '$INPUT') return false;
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
      return type === 'theater' && host === 'ibdb.com'
        && /^\/(?:broadway-show|broadway-production|tour-production)\/(?:[a-z0-9]+(?:-[a-z0-9]+)*-{1,2})?[1-9][0-9]*\/?$/i.test(path);
    case 'mtishows':
      return type === 'theater' && host === 'mtishows.com' && /^\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/i.test(path)
        && recipe.urls.includes(url.origin + path.toLowerCase().replace(/\/$/, ''));
    default:
      return false;
  }
}
