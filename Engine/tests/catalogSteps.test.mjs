import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { executeCatalogSteps } from '../src/catalogSteps.mjs';

function run(recipe, phase, input, request) {
  const definition = JSON.parse(readFileSync(new URL(`../../${recipe}.json`, import.meta.url)));
  return executeCatalogSteps(definition[phase], { input, region: 'ES', request });
}

const query = 'Rock & roll + "Niño" #1 \\ $INPUT $& $i';

test('IMDb keeps GraphQL and indexed variables separate from search and provider text', async () => {
  const entity = { id: 'tt0133093', titleText: { text: query }, releaseYear: { year: 1999 } };
  const search = await run('movies/imdbgraphql', 'autocomplete_steps', query, (url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(options.method, 'POST');
    assert.match(body.query, /\$term/);
    assert.deepEqual(body.variables, { term: query });
    return { data: { mainSearch: { edges: [{ node: { entity } }] } } };
  });
  assert.equal(search.TITLE0, query);
  assert.equal(search.SUBTITLE0, '1999');
  assert.equal(search.URL0, 'https://m.imdb.com/title/tt0133093/');
  assert.equal(search.TITLE1, undefined);
  for (const recipe of ['movies/imdbgraphql', 'tv_shows/imdb', 'videogames/imdb']) {
    const item = await run(recipe, 'url_steps', search.URL0, (url, { body }) => {
      assert.deepEqual(JSON.parse(body).variables, { id: entity.id });
      return { data: { title: { ...entity, releaseDate: { year: 2024, month: 2, day: 29 },
        keywords: { edges: ['ps5', 'PlayStation 5', 'unknown'].map(text => ({ node: { text } })) } } } };
    });
    assert.equal(item.DATE, '1999');
    if (recipe === 'videogames/imdb') {
      assert.equal(item.TAGS, 'PlayStation 5');
      assert.equal(item.RELEASE_DATE, '2024-02-29');
    }
  }
});

test('both IMDb movie recipes preserve year and use only the precision supplied by the detail response', async () => {
  for (const recipe of ['movies/imdb', 'movies/imdbgraphql']) {
    for (const [releaseDate, expected] of [
      [{ year: 2027, month: 1, day: 22 }, '2027-01-22'],
      [{ year: 2028, month: 2, day: 29 }, '2028-02-29'],
      [{ year: 2027, month: 1, day: null }, '2027-01'],
      [{ year: 2027, month: 12 }, '2027-12'],
      [{ year: 2027 }, ''],
      [{ year: 2027, month: 13 }, ''],
      [{ year: 2027, month: 2, day: 29 }, ''],
      [{ year: 2027, month: 3, day: 0 }, ''],
      [{ year: 2027, month: '4|$INPUT', day: null }, ''],
      [{ year: 2027, month: 4, day: '12' }, ''],
      [null, ''],
      [undefined, '']
    ]) {
      let requests = 0;
      const item = await run(recipe, 'url_steps', 'https://www.imdb.com/title/tt0133093/', (_, { body }) => {
        requests++;
        assert.match(JSON.parse(body).query, /releaseDate \{ year month day \}/);
        return { data: { title: { releaseYear: { year: 2026 }, releaseDate } } };
      });
      assert.equal(requests, 1);
      assert.equal(item.DATE, '2026');
      assert.equal(item.RELEASE_DATE, expected);
    }
  }
});

test('Apple and Goodreads encode query strings once and preserve provider URLs', async () => {
  const result = await run('books/goodreads', 'autocomplete_steps', query, url => {
    assert.equal(new URL(url).searchParams.get('q'), query);
    return [{ title: 'A Book', bookUrl: '/book/show/123?$INPUT' }];
  });
  assert.equal(result.URL0, 'https://www.goodreads.com/book/show/123?$INPUT');
  for (const type of ['albums', 'artists', 'songs', 'podcasts', 'software']) {
    const recipe = type + '/apple';
    const itemUrl = 'https://music.apple.com/es/album/album/123';
    const row = { trackId: 123, artistLinkUrl: itemUrl, trackViewUrl: 'https://apps.apple.com/es/app/test/id123',
      collectionViewUrl: itemUrl, artworkUrl100: 'https://example.com/image/100x100bb.jpg' };
    const search = await run(recipe, 'autocomplete_steps', query, url => {
      const params = new URL(url).searchParams;
      assert.equal(params.get('country'), 'ES');
      assert.equal(params.get('term'), query);
      return { results: [row] };
    });
    assert.ok(search.URL0);
    if (type === 'artists') continue;
    const item = await run(recipe, 'url_steps', search.URL0, url => {
      assert.equal(new URL(url).searchParams.get('id'), '123');
      return { results: [row, { trackName: 'First track' }] };
    });
    assert.equal(item.COVER, 'https://example.com/image/300x300bb.jpg');
    if (type === 'albums') assert.equal(item.TRACK_TITLE1, 'First track');
  }
});

test('AniList uses the recipe fallback title and score table', async () => {
  const media = { title: { romaji: 'Frieren' }, siteUrl: 'https://anilist.co/anime/154587', averageScore: 90 };
  const search = await run('anime/anilist', 'autocomplete_steps', query, () => ({ data: { Page: { media: [media] } } }));
  assert.equal(search.TITLE0, 'Frieren');
  const item = await run('anime/anilist', 'url_steps', search.URL0, (url, { body }) => {
    assert.match(JSON.parse(body).query, /id:154587/);
    return { data: { Media: media } };
  });
  assert.equal(item.RATING, '4.5');
});

test('BoardGameGeek retains outputs across two requests and propagates outages', async () => {
  const link = 'https://boardgamegeek.com/boardgame/13/catan';
  const item = await run('boardgames/boardgamegeek', 'url_steps', link, url =>
    url.includes('geekitems') ? { item: { name: 'Catan' } } : { item: { stats: { average: 7.1 } } });
  assert.equal(item.TITLE, 'Catan');
  assert.equal(item.RATING, 7.1);
  await assert.rejects(run('boardgames/boardgamegeek', 'url_steps', link, () => { throw Error('offline'); }), /offline/);
});

test('portable steps reject unsafe loops, unsupported commands and unknown variables', async () => {
  const runStep = step => executeCatalogSteps([{ output: { name: 'X' }, ...step }], { input: query });
  assert.equal((await runStep({ command: 'url_encode', input: '$INPUT' })).X, encodeURIComponent(query));
  await assert.rejects(runStep({ command: 'load' }));
  await assert.rejects(runStep({ command: 'store', input: '$HOME' }));
  await assert.rejects(runStep({ command: 'json_store_text', input: '$HOME', locator: 'leak' }));
  for (const to of ['1000', '1 + 1']) {
    await assert.rejects(runStep({ command: 'store', config: { loop: { index: 'i', from: 0, to, step: 1 } } }));
  }
  const step = { command: 'api_request', url: 'https://example.com', output: { name: 'JSON' } };
  let count = 0;
  await assert.rejects(executeCatalogSteps([step, step, step], { input: query, request: () => ++count }));
  assert.equal(count, 2);
});
