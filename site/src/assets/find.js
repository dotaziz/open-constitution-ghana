const form = document.getElementById("find");
const input = document.getElementById("find-input");
const list = document.getElementById("find-results");
const LIMIT = 8;
let targets;
let generation = 0;

function dismiss() {
  generation++;
  list.hidden = true;
}

function fitResults() {
  const viewport = window.visualViewport;
  const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
  const top = form.getBoundingClientRect().bottom + 4;
  list.style.setProperty("--find-height", `${Math.max(0, bottom - top - 8)}px`);
}

function loadTargets() {
  targets ??= fetch(new URL("../targets.json", import.meta.url)).then((response) => {
    if (!response.ok) throw new Error(`targets.json returned ${response.status}`);
    return response.json();
  });
  // A failed load is retried on the next keystroke; pressing Enter still opens the full search page.
  targets.catch(() => (targets = undefined));
  return targets;
}

function match(items, query) {
  if (/^\d+$/.test(query)) {
    const starts = items.filter((item) => item.id.startsWith(`art/${query}`));
    return starts.toSorted((a, b) => a.id.length - b.id.length);
  }
  const words = query.toLowerCase().split(/\s+/);
  return items.filter((item) => words.every((word) => item.label.toLowerCase().includes(word)));
}

function row(href, text) {
  const link = Object.assign(document.createElement("a"), { href, textContent: text });
  const item = document.createElement("li");
  item.append(link);
  return item;
}

async function update() {
  const request = ++generation;
  const query = input.value.trim();
  if (!query) return void (list.hidden = true);
  const found = await loadTargets().then(
    (items) => match(items, query),
    () => [],
  );
  if (
    request !== generation ||
    query !== input.value.trim() ||
    !form.contains(document.activeElement)
  )
    return;
  list.replaceChildren(
    ...found
      .slice(0, LIMIT)
      .map((item) => row(new URL(`..${item.url}`, import.meta.url), item.label)),
    row(
      new URL(`../search/?q=${encodeURIComponent(query)}`, import.meta.url),
      `Search the full text for “${query}”`,
    ),
  );
  list.hidden = false;
  fitResults();
}

input.addEventListener("focus", () => void loadTargets().catch(() => {}));
input.addEventListener("input", () => void update());
form.addEventListener("submit", (event) => {
  const first = /^\d+$/.test(input.value.trim()) && !list.hidden && list.querySelector("a");
  if (!first) return;
  event.preventDefault();
  location.href = first.href;
});
form.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    dismiss();
    input.focus();
  }
  if (!["ArrowDown", "ArrowUp"].includes(event.key) || list.hidden) return;
  event.preventDefault();
  const stops = [input, ...list.querySelectorAll("a")];
  const step = event.key === "ArrowDown" ? 1 : -1;
  stops.at((stops.indexOf(document.activeElement) + step) % stops.length).focus();
});
form.addEventListener("focusout", (event) => {
  if (!form.contains(event.relatedTarget)) dismiss();
});
addEventListener("resize", fitResults);
addEventListener("scroll", fitResults, { passive: true });
window.visualViewport?.addEventListener("resize", fitResults);
window.visualViewport?.addEventListener("scroll", fitResults);
