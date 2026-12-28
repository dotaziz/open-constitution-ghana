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
