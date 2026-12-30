import { expect, test } from "bun:test";
import engine from "../package.json";
import series from "../../tv_shows/tmdb.json";
import series32 from "../../tv_shows/engine-32/tmdb.json";
import podcast from "../../podcasts/apple.json";
import podcast32 from "../../podcasts/engine-32/apple.json";

function parameters(recipe, output) {
  const anchors = recipe.url_steps.filter(step => step.output?.name === output);
  expect(anchors.length).toBe(1);
  const [step] = anchors;
  expect(step.command).toBe("store");
  expect(step.output.show).not.toBe(true);
  return step.config.parameters;
}

for (const [base, variant, output, action, previous] of [
  [series, series32, "SEASSONS_URL", "tmdb-v1", 25],
  [podcast, podcast32, "APIURL", "apple-podcasts-v1", 17]
]) {
  test(action + " is opt-in and does not change discovery, URL steps or result fields", () => {
    expect(Number(engine.version)).toBeGreaterThanOrEqual(32);
    expect(base.engine_version).toBe(previous);
    expect(variant.engine_version).toBe(32);
    // The catalog serializes URL steps as JSON and returns them under the same recipe UUID.
    const decoded = JSON.parse(JSON.stringify(variant));
    const rules = parameters(decoded, output);
    expect(rules["episodes.action"]).toBe(action);
    expect(Object.keys(rules).length).toBeLessThanOrEqual(80);
    for (const [name, value] of Object.entries(rules)) {
      expect(name).toMatch(/^episodes\.[a-zA-Z.]+$/);
      expect(name.length).toBeLessThanOrEqual(80);
      expect(typeof value).toBe("string");
      expect(value.length).toBeGreaterThan(0);
      expect(Buffer.byteLength(value)).toBeLessThanOrEqual(256);
    }
    const anchor = decoded.url_steps.find(step => step.output?.name === output);
    delete anchor.config.parameters;
    if (!Object.keys(anchor.config).length) delete anchor.config;
    decoded.engine_version = previous;
    expect(decoded).toEqual(base);
  });
}

test("TMDB rules select each linked season and keep missing metadata inside its own card", () => {
  const rules = parameters(series32, "SEASSONS_URL");
  function project(html, section, names) {
    const prefix = "episodes." + section + ".";
    const scope = rules[prefix + "scope"];
    const rows = [];
    const reader = new HTMLRewriter().on(scope, { element() { rows.push({}); } });
    for (const name of names) {
      const field = prefix + name;
      expect(rules[field]).toBeDefined();
      const attr = rules[field + ".attribute"];
      reader.on(scope + " " + rules[field], {
        element(element) {
          if (attr) rows.at(-1)[name] = element.getAttribute(attr);
        },
        text(chunk) {
          if (!attr && chunk.text) rows.at(-1)[name] = chunk.text;
        }
      });
    }
    reader.transform(html);
    return rows;
  }
  const link = "/tv/42-show/season/3";
  expect(project('<div class="season_wrapper"><h2><a href="' + link +
    '">Spring</a></h2><h4>2005 • 2 episodes</h4></div>', "index", ["title", "link", "metadata"]))
    .toEqual([{ title: "Spring", link, metadata: "2005 • 2 episodes" }]);
  const card = (n, date) => '<div class="card"><h3><a data-episode-id="id' + n +
    '" data-season-number="3" data-episode-number="' + n + '" href="' + link + '/episode/' +
    n + '">Title ' + n + '</a></h3>' + date + '</div>';
  const rows = project('<div class="episode_list">' + card(1, '<span class="date">May</span>') +
    card(2, "") + '</div>', "cards", ["number", "id", "season", "title", "link", "date"]);
  expect(rows).toEqual([
    { number: "1", id: "id1", season: "3", title: "Title 1", link: link + "/episode/1", date: "May" },
    { number: "2", id: "id2", season: "3", title: "Title 2", link: link + "/episode/2" }
  ]);
});

test("Apple uses bounded lookup options and distinct feed and episode metadata", () => {
  const rules = parameters(podcast32, "APIURL");
  expect(rules["episodes.request.limit"]).toMatch(/^(?:[1-9]\d?|1\d\d|200)$/);
  expect(["default", "YES", "NO"]).toContain(rules["episodes.request.explicit"]);
  expect(["true", "false"]).toContain(rules["episodes.request.rss"]);
  const apple = { results: [{ trackName: "Serial", feedUrl: "https://feeds.simplecast.com/PpzWFGhg" },
    { trackName: "The Alibi", releaseDate: "2014-10-03T08:00:00Z", trackTimeMillis: 3180000 }] };
  const [show, episode] = apple[rules["episodes.lookup.results"]];
  expect(show[rules["episodes.lookup.feed"]]).toBe(apple.results[0].feedUrl);
  expect(episode[rules["episodes.lookup.title"]]).toBe("The Alibi");
  expect(episode[rules["episodes.lookup.durationMillis"]]).toBe(3180000);
  const rss = { title: "Serial S01 - Ep. 1: The Alibi", "itunes:season": "1", "itunes:episode": "1",
    "itunes:duration": "53:00", "itunes:image": { href: "episode.jpg" } };
  expect(["title", "season", "episode", "duration"].map(key => rss[rules["episodes.rss." + key]]))
    .toEqual([rss.title, "1", "1", "53:00"]);
  expect(rss[rules["episodes.rss.artwork"]][rules["episodes.rss.artworkAttribute"]]).toBe("episode.jpg");
  expect(Object.keys(rules).some(key => /guid|identity|redirect|host/i.test(key))).toBe(false);
});
