import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildModel } from "../lib/model.js";
import { describePath, diffWords, escapeHtml, sentenceCase } from "../lib/text.js";

const model = buildModel();
const article = (num) => model.articles.find((item) => item.num === num);

test("covers every article and chapter", () => {
  assert.deepEqual(
    model.articles.map((item) => item.num),
    Array.from({ length: 299 }, (_, i) => i + 1),
  );
  assert.equal(model.chapters.length, 26);
  assert.ok(model.chapters.every((chapter) => chapter.articles.length > 0));
});

test("entrenchment follows article 290(1)", () => {
  const listed = [
    1, 2, 3, 4, 5, 11, 42, 43, 46, 49, 55, 56, 93, 106, 125, 127, 129, 145, 146, 162, 174, 187, 200,
    210, 216, 225, 231, 240, 252, 270, 286, 293, 299,
  ];
  const inChapters = model.articles
    .filter((item) => [5, 8, 25].includes(item.chapter))
    .map((item) => item.num);
  const expected = [...new Set([...listed, ...inChapters])].toSorted((a, b) => a - b);
  assert.deepEqual(
    model.articles.filter((item) => item.entrenched).map((item) => item.num),
    expected,
  );
  assert.notEqual(article(162).entrenched, "whole");
});

test("Act 527 is attached to the nine articles it changed", () => {
  const amended = model.articles.filter((item) => item.amendments.length).map((item) => item.num);
  assert.deepEqual(amended, [8, 9, 112, 114, 166, 199, 201, 206, 211]);
});

test("the pending dual citizenship bill shows on articles 8 and 94 only", () => {
  const slug = "2025-dual-citizenship";
  const touched = model.articles.filter((item) =>
    item.liveBills.some((bill) => bill.slug === slug),
  );
  assert.deepEqual(
    touched.map((item) => item.num),
    [8, 94],
  );
});

test("text helpers", () => {
  assert.deepEqual(describePath("(1)(a)"), { depth: 1, label: "(a)" });
  assert.deepEqual(describePath("(2)+tail"), { depth: 0, label: "" });
  assert.equal(escapeHtml('<a href="x">'), "&lt;a href=&quot;x&quot;&gt;");
  assert.equal(sentenceCase("TERRITORIES OF GHANA"), "Territories of Ghana");
  const diff = diffWords("shall consist of fifteen members", "shall consist of eighteen members");
  assert.deepEqual(
    diff.old.filter((part) => part.changed),
    [{ text: "fifteen", changed: true }],
  );
  assert.equal(diffWords("one two", "three four"), null);
});

test("article names include amendment procedure and existing changes", () => {
  assert.match(article(1).accessibleName, /Article 1,.*needs a referendum/);
  assert.match(
    article(8).accessibleName,
    /needs two-thirds of all MPs, changed in 1996, live bill/,
  );
  assert.match(article(162).accessibleName, /partly needs a referendum/);
});

test("proposal chapters include both affected articles and new chapter provisions", () => {
  assert.deepEqual(model.proposals.find((item) => item.id === "crc-002").chapters, [8]);
  assert.deepEqual(model.proposals.find((item) => item.id === "crc-016").chapters, [8]);
  assert.deepEqual(model.proposals.find((item) => item.id === "crc-039").chapters, [7, 8]);
  assert.deepEqual(model.proposals.find((item) => item.id === "crc-064").chapters, []);
  for (const item of model.proposals) {
    assert.equal(item.chapters.length, new Set(item.chapters).size);
    assert.ok(item.chapters.every((num) => num >= 1 && num <= 26));
    for (const p of item.provisions) assert.ok(item.chapters.includes(p.chapter));
  }
});

test("bill topics cover the recorded bills and distinguish unpublished subjects", () => {
  const topics = JSON.parse(readFileSync(new URL("../src/_data/billTopics.json", import.meta.url)));
  assert.deepEqual(Object.keys(topics).sort(), model.bills.map((bill) => bill.id).sort());
  assert.match(topics["bill/2016-election-date"], /first Monday in November/);
  assert.match(topics["bill/2025-dual-citizenship"], /dual citizens/);
  for (const id of ["bill/2014-non-entrenched", "bill/2026-cric-no1", "bill/2026-cric-no2"])
    assert.match(topics[id], /not published yet/);
});

test("amendment overview links each affected article once with its title", () => {
  const act = model.acts.find((item) => item.id === "act527");
  assert.deepEqual(
    act.affectedArticles.map((item) => item.num),
    [8, 9, 112, 114, 166, 199, 201, 206, 211],
  );
  assert.ok(
    act.affectedArticles.every((item) => item.title && item.url === `/article/${item.num}/`),
  );
});

test("every government position has a label and only judgment-based cases are shown", () => {
  for (const item of model.proposals) assert.notEqual(item.positionLabel, item.position, item.id);
  const cases = new Set(model.articles.flatMap((item) => item.cases));
  for (const item of cases) assert.match(item.basis, /judgment/);
});

test("every finding has a plain summary and shows its evidence and counterargument", () => {
  const { main, minor } = model.findings;
  const summaries = JSON.parse(
    readFileSync(new URL("../src/_data/findingSummaries.json", import.meta.url), "utf8"),
  );
  const shown = [...main, ...minor];
  assert.deepEqual(shown.map((item) => item.id).toSorted(), Object.keys(summaries).toSorted());
  for (const item of shown) {
    assert.ok(item.summary && item.bestCounterargument, item.id);
    assert.ok(item.provisions.length > 0, item.id);
  }
});

test("the twelve wordings that differ in the printed copy are noted on the right provisions", () => {
  const all = [...model.articles, ...model.schedules.flatMap((schedule) => schedule.provisions)];
  const noted = all.filter((item) => item.units.some((unit) => unit.printNotes.length));
  assert.deepEqual(
    noted.map((item) => item.id),
    [
      "art/36",
      "art/101",
      "art/116",
      "art/145",
      "art/205",
      "art/206",
      "art/218",
      "art/242",
      "art/264",
      "art/273",
      "art/286",
      "sch1/35",
    ],
  );
});
