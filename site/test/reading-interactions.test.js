import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

// The scripts run outside a module here, so give them the address a browser would.
const source = (name) =>
  readFileSync(new URL(`../src/assets/${name}.js`, import.meta.url), "utf8").replaceAll(
    "import.meta.url",
    '"https://example.test/project/assets/script.js"',
  );
const events = () => ({
  listeners: {},
  addEventListener(name, fn) {
    this.listeners[name] = fn;
  },
});

test("find results stay dismissed when their request finishes after Escape or focus leaves", async () => {
  for (const dismissal of ["Escape", "focusout"]) {
    let resolve;
    const form = {
      ...events(),
      contains: (node) => node === input,
      getBoundingClientRect: () => ({ bottom: 200 }),
    };
    const input = { ...events(), value: "citizenship", focus() {} };
    const properties = {};
    const list = {
      hidden: true,
      replaceChildren() {},
      style: {
        setProperty: (key, value) => {
          properties[key] = value;
        },
      },
    };
    const nodes = { find: form, "find-input": input, "find-results": list };
    const document = {
      activeElement: input,
      getElementById: (id) => nodes[id],
      createElement: () => ({ append() {} }),
    };
    const viewport = { ...events(), offsetTop: 10, height: 400 };
    runInNewContext(source("find"), {
      URL,
      document,
      window: { visualViewport: viewport },
      addEventListener() {},
      fetch: () =>
        new Promise((done) => {
          resolve = done;
        }),
    });
    const pending = input.listeners.input();
    if (dismissal === "Escape") form.listeners.keydown({ key: "Escape" });
    else form.listeners.focusout({ relatedTarget: null });
    resolve({
      ok: true,
      json: async () => [{ id: "art/8", label: "Citizenship", url: "/article/8/" }],
    });
    await pending;
    await new Promise((done) => setImmediate(done));
    assert.equal(list.hidden, true);
    input.listeners.input();
    await new Promise((done) => setImmediate(done));
    assert.equal(list.hidden, false);
    assert.equal(properties["--find-height"], "198px");
  }
});

test("article arrows preserve modified keys, editing and active text selections", () => {
  const document = {
    ...events(),
    querySelector: (selector) =>
      selector === "[data-target]"
        ? { dataset: {} }
        : {
            click: () => {
              clicks++;
            },
          },
    createElement: () => ({ append() {}, remove() {}, addEventListener() {} }),
  };
  let clicks = 0;
  let isCollapsed = true;
  runInNewContext(source("article"), {
    URLSearchParams,
    document,
    location: { hash: "" },
    addEventListener() {},
    window: { getSelection: () => ({ isCollapsed }) },
  });
  const key = document.listeners.keydown;
  const event = { key: "ArrowRight", target: { closest: () => null } };
  for (const modifier of ["shiftKey", "altKey", "ctrlKey", "metaKey"])
    key({ ...event, [modifier]: true });
  isCollapsed = false;
  key(event);
  isCollapsed = true;
  key({ ...event, target: { closest: () => ({}) } });
  assert.equal(clicks, 0);
  key(event);
  assert.equal(clicks, 1);
});

test("proposal filters restore and remember words, position and every matching chapter", () => {
  const controls = Object.fromEntries(
    ["words", "position", "chapter"].map((name) => [name, { value: "", disabled: true }]),
  );
  const form = { ...events(), elements: Object.assign(Object.values(controls), controls) };
  const nodes = [
    { textContent: "Presidential powers", dataset: { position: "modify", chapters: "7 8" } },
    { textContent: "Presidential powers", dataset: { position: "accept", chapters: "8" } },
    { textContent: "New commission", dataset: { position: "modify", chapters: "" } },
  ];
  const shown = {};
  let url = new URL(
    "https://example.test/proposals/?words=presidential&position=modify&chapter=8#crc-039",
  );
  const location = {
    get href() {
      return url.href;
    },
    get search() {
      return url.search;
    },
  };
  runInNewContext(source("proposals"), {
    document: {
      getElementById: (id) => (id === "filters" ? form : shown),
      querySelectorAll: () => nodes,
    },
    location,
    URL,
    URLSearchParams,
    addEventListener() {},
    history: {
      replaceState: (_state, _title, next) => {
        url = next;
      },
    },
  });
  assert.deepEqual(
    nodes.map((node) => node.hidden),
    [false, true, true],
  );
  assert.ok(Object.values(controls).every((control) => !control.disabled));
  controls.words.value = "commission";
  controls.chapter.value = "";
  form.listeners.input();
  assert.deepEqual(
    nodes.map((node) => node.hidden),
    [true, true, false],
  );
  assert.equal(url.searchParams.get("words"), "commission");
  assert.equal(url.searchParams.has("chapter"), false);
  assert.equal(url.hash, "#crc-039");
});

test("home highlights restore from the URL, toggle off and reject unknown filters", () => {
  const buttons = ["hard", "plain", "was-changed", "has-bill"].map((show) => ({
    dataset: { show },
    pressed: "false",
    setAttribute(_name, value) {
      this.pressed = value;
    },
    getAttribute() {
      return this.pressed;
    },
  }));
  const key = { ...events(), children: buttons };
  const loom = { ...events(), dataset: {} };
  const nodes = { key, loom, readout: {} };
  const navigation = events();
  let url = new URL("https://example.test/?show=has-bill&keep=yes");
  runInNewContext(source("home"), {
    document: { getElementById: (id) => nodes[id] },
    location: {
      get href() {
        return url.href;
      },
      get search() {
        return url.search;
      },
    },
    URL,
    URLSearchParams,
    addEventListener: navigation.addEventListener.bind(navigation),
    history: {
      replaceState: (_state, _title, next) => {
        url = next;
      },
    },
  });
  assert.equal(loom.dataset.show, "has-bill");
  assert.equal(buttons[3].pressed, "true");
  key.listeners.click({ target: { closest: () => buttons[3] } });
  assert.equal(loom.dataset.show, undefined);
  assert.equal(url.searchParams.has("show"), false);
  assert.equal(url.searchParams.get("keep"), "yes");
  url.searchParams.set("show", "unknown");
  navigation.listeners.popstate();
  assert.ok(buttons.every((button) => button.pressed === "false"));
});

test("search remembers typing, clear and Escape, and restores nonempty and empty history", async () => {
  const holder = events();
  const navigation = events();
  const instances = [];
  class PagefindUI {
    constructor() {
      instances.push(this);
    }
    triggerSearch(query) {
      this.query = query;
    }
    destroy() {
      this.destroyed = true;
    }
  }
  let url = new URL("https://example.test/search/?q=citizenship&keep=yes");
  // Substitute only the browser bundle loader; exercise the wrapper and its event handlers.
  const script = source("search").replace(
    "await import(`${bundlePath}pagefind-ui.js`)",
    "await loadUI()",
  );
  await runInNewContext(`(async () => { ${script} })()`, {
    document: { getElementById: () => holder },
    window: { PagefindUI },
    loadUI: async () => {},
    location: {
      get href() {
        return url.href;
      },
      get search() {
        return url.search;
      },
    },
    URL,
    URLSearchParams,
    addEventListener: navigation.addEventListener.bind(navigation),
    history: {
      replaceState: (_state, _title, next) => {
        url = next;
      },
    },
  });
  assert.equal(instances[0].query, "citizenship");
  holder.listeners.input({ target: { matches: () => true, value: "President" } });
  assert.equal(url.searchParams.get("q"), "President");
  holder.listeners.click({ target: { closest: () => ({}) } });
  assert.equal(url.searchParams.has("q"), false);
  holder.listeners.input({ target: { matches: () => true, value: "rights" } });
  holder.listeners.keydown({ key: "Escape", target: { matches: () => true } });
  assert.equal(url.searchParams.has("q"), false);
  navigation.listeners.popstate();
  assert.equal(instances[0].destroyed, true);
  assert.equal(instances[1].query, undefined);
  url.searchParams.set("q", "Parliament");
  navigation.listeners.popstate();
  assert.equal(instances[2].query, "Parliament");
  assert.equal(url.searchParams.get("keep"), "yes");
});
