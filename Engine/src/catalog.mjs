import { executeCatalogSteps } from './catalogSteps.mjs';

const imdbKinds = { movie: ['movie', 'tvMovie', 'short'], tvshow: ['tvSeries', 'tvMiniSeries'], videogames: ['videoGame'] };
const appleHosts = { album: 'music', song: 'music', artist: 'music', podcast: 'podcasts', software: 'apps' };

function https(value) {
  if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\/[^/]/.test(value)
      || /[\s\\\x00-\x1f\x7f]/.test(value) || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.username || url.password || url.port ? null : url;
}

// Only preserve the storefront and public item identifier. Never fetch the supplied URL.
export function catalogLink(type, value) {
  const url = https(value);
  if (!url) return null;
  const { hostname, pathname, searchParams } = url;
  if (Object.hasOwn(imdbKinds, type) && /^(?:www\.|m\.)?imdb\.com$/.test(hostname)) {
    const id = /^\/title\/(tt\d{1,12})\/?$/.exec(pathname)?.[1];
    return id && { id, url: 'https://www.imdb.com/title/' + id + '/' };
  }
  if (type === 'anime' && hostname === 'anilist.co') {
    const id = /^\/anime\/([1-9]\d{0,8})(?:\/[^/]*)?\/?$/.exec(pathname)?.[1];
    return id && { id, url: 'https://anilist.co/anime/' + id };
  }
  if (type === 'boardgame' && /^(?:www\.)?boardgamegeek\.com$/.test(hostname)) {
    const id = /^\/boardgame\/([1-9]\d{0,9})(?:\/[^/]*)?\/?$/.exec(pathname)?.[1];
    return id && { id, url: 'https://boardgamegeek.com/boardgame/' + id };
  }
  if (type === 'book' && hostname === 'www.goodreads.com') {
    const id = /^\/book\/show\/([1-9]\d{0,11})(?:[-.][^/]*)?\/?$/.exec(pathname)?.[1];
    return id && { id, url: 'https://www.goodreads.com/book/show/' + id };
  }
  if (!Object.hasOwn(appleHosts, type)) return null;
  if (type === 'song' && hostname === 'itunes.apple.com' && pathname === '/lookup') {
    const id = searchParams.get('id'), country = searchParams.get('country');
    if (!/^[1-9]\d{0,15}$/.test(id) || !/^[a-z]{2}$/i.test(country)) return null;
    return { id, country, url: 'https://music.apple.com/' + country.toLowerCase() + '/song/' + id };
  }
  if (hostname !== appleHosts[type] + '.apple.com' && hostname !== 'itunes.apple.com') return null;
  const match = /^\/([a-z]{2})\/(song|album|podcast|artist|app)\/(?:[^/]+\/)?(?:id)?([1-9]\d{0,15})\/?$/i.exec(pathname);
  if (!match) return null;
  const [, country, section, pathId] = match;
  const track = searchParams.get('i');
  if (section === 'album' && type === 'song' && /^[1-9]\d{0,15}$/.test(track)) {
    return { id: track, country, url: url.origin + pathname + '?i=' + track };
  }
  if (section !== (type === 'software' ? 'app' : type) || track !== null) return null;
  return { id: pathId, url: url.origin + pathname, country };
}

export function coverURL(value) {
  const url = https(value);
  if (!url || !/(^|\.)(?:media-amazon\.com|mzstatic\.com|gr-assets\.com|goodreads\.com|anilist\.co|geekdo-images\.com)$/.test(url.hostname)) return;
  return url.href;
}

function text(value, limit) {
  if (typeof value !== 'string' && typeof value !== 'number') return;
  const clean = String(value).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (clean && clean.length <= limit && !/^(?:null|<null>|undefined)$/i.test(clean)) return clean;
}

export async function searchCatalog(recipe, { type, query, limit = 6, region }, request) {
  const values = await executeCatalogSteps(recipe.search, { input: query, region, request });
  const rows = {
    imdb: values.JSON?.data?.mainSearch?.edges, apple: values.JSON?.results,
    anilist: values.JSON?.data?.Page?.media, goodreads: values.JSON,
  }[recipe.provider];
  if (!Array.isArray(rows)) throw new Error('Unrecognized catalog results');
  const candidates = [], seen = new Set();
  for (let i = 0; i < 10 && candidates.length < limit; i++) {
    const link = catalogLink(type, values['URL' + i]);
    const title = text(values['TITLE' + i], 1000);
    if (!link || !title || seen.has(link.id)) continue;
    seen.add(link.id);
    const subtitle = text(values['SUBTITLE' + i], 300);
    const cover = coverURL(values['COVER' + i]);
    candidates.push({ title, url: link.url, ...(subtitle && { subtitle }), ...(cover && { cover }),
      resolvable: Boolean(recipe.resolve) });
  }
  if (rows.length && !candidates.length) throw new Error('Invalid catalog candidates');
  return { type, provider: recipe.provider, candidates };
}

function matches(type, link, values) {
  if (Object.hasOwn(imdbKinds, type)) {
    const title = values.JSON?.data?.title;
    return title?.id === link.id && imdbKinds[type].includes(title.titleType?.id);
  }
  if (Object.hasOwn(appleHosts, type)) {
    const item = values.JSON?.results?.[0];
    const id = type === 'album' ? item?.collectionId : item?.trackId;
    if (String(id) !== link.id) return false;
  }
  return catalogLink(type, values.URL)?.id === link.id;
}

export async function resolveItem(recipe, { type, region }, link, request) {
  // Apple slugs can contain other numbers. Feed the recipe a single, unambiguous ID.
  const section = type === 'software' ? 'app' : type;
  const prefix = type === 'software' || type === 'podcast' ? 'id' : '';
  const input = recipe.provider === 'apple'
    ? 'https://' + appleHosts[type] + '.apple.com/' + link.country + '/' + section + '/' + prefix + link.id
    : link.url;
  const values = await executeCatalogSteps(recipe.resolve, { input, region: link.country ?? region, request });
  const title = text(values.TITLE, 1000);
  if (values.JSON && !values.JSON.data && !Array.isArray(values.JSON.results)) throw new Error('Invalid catalog detail');
  if (recipe.provider === 'boardgamegeek' && !values.DETAIL_JSON?.item) throw new Error('Invalid game detail');
  if (!title || !matches(type, link, values)) return null;
  const attributes = {};
  for (const [source, target] of Object.entries(recipe.fields)) {
    if (target === 'title' || target === 'url') continue;
    const value = target === 'COVER' ? coverURL(values[source]) : text(values[source], 4000);
    if (target === 'TIME' && !/^\d+ min$/.test(value)) continue;
    if (target === 'PLAYERS' && !/^\d+ - \d+$/.test(value)) continue;
    if (value) attributes[target] = value;
  }
  return { type, title, url: catalogLink(type, values.URL)?.url ?? link.url, attributes };
}
