import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = new URL("../_site/", import.meta.url).pathname;

test("every internal link and anchor in the built site works", { skip: !existsSync(root) }, () => {
  const pages = readdirSync(root, { recursive: true }).filter(
    (name) => name.endsWith(".html") && !name.startsWith("pagefind"),
  );
  const cache = new Map();
  const load = (file) => {
    if (!cache.has(file)) {
      const html = readFileSync(file, "utf8");
      const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
      cache.set(file, { html, ids: new Set(ids), repeated: ids.length - new Set(ids).size });
    }
    return cache.get(file);
  };
  const problems = new Set();
  for (const page of pages) {
    const { html, repeated } = load(join(root, page));
    if (repeated) problems.add(`${page}: repeated ids`);
    if (/undefined|\[object |NaN/.test(html)) problems.add(`${page}: missing value`);
    for (const [, link] of html.matchAll(/href="(\/[^"]*)"/g)) {
      const [path, hash] = link.replace(/\?[^#]*/, "").split("#");
      let target = join(root, path);
      if (existsSync(target) && statSync(target).isDirectory()) target = join(target, "index.html");
      if (!existsSync(target)) problems.add(`${page}: ${link}`);
      else if (hash && !load(target).ids.has(decodeURIComponent(hash)))
        problems.add(`${page}: ${link}`);
    }
  }
  assert.ok(pages.length > 300);
  assert.deepEqual([...problems].slice(0, 20), []);
});

test(
  "search engines get a distinct title, description and address for every page",
  { skip: !existsSync(root) },
  () => {
    const urls = [
      ...readFileSync(join(root, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g),
    ].map((m) => m[1]);
    assert.ok(urls.length > 340);
    const seen = { title: new Set(), description: new Set() };
    for (const url of urls) {
      const html = readFileSync(
        join(root, new URL(url).pathname.replace("/open-constitution-ghana", ""), "index.html"),
        "utf8",
      );
      assert.ok(html.includes(`<link rel="canonical" href="${url}">`), url);
      const title = html.match(/<title>([^<]+)<\/title>/)[1];
      const description = html.match(/<meta name="description" content="([^"]+)">/)[1];
      assert.ok(description.length > 25 && description.length < 260, `${url}: ${description}`);
      for (const [name, value] of Object.entries({ title, description })) {
        assert.ok(!seen[name].has(value), `${url} repeats the ${name} ${value}`);
        seen[name].add(value);
      }
    }
  },
);
