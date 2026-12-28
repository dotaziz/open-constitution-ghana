const article = document.querySelector("[data-target]");
const tools = document.createElement("span");
tools.className = "clause-tools";
const copy = Object.assign(document.createElement("button"), { type: "button" });
const suggest = Object.assign(document.createElement("a"), {
  textContent: "Suggest a change to this clause",
});
tools.append(copy);
if (!("readOnly" in article.dataset)) tools.append(suggest);

copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    copy.textContent = "Link copied";
  } catch {
    copy.textContent = "Copy the link from the address bar";
  }
});

/** Shows the tools under whichever clause the address points to. */
function showTools() {
  tools.remove();
  const unit = location.hash && document.getElementById(location.hash.slice(1));
  if (!unit || !article.contains(unit)) return;
  const clause = unit.id
    .split("-")
    .map((part) => `(${part})`)
    .join("");
  copy.textContent = "Copy link";
  suggest.href = `/suggest/?${new URLSearchParams({ target: article.dataset.target, clause })}`;
  unit.append(tools);
}
addEventListener("hashchange", showTools);
showTools();

document.addEventListener("keydown", (event) => {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    window.getSelection()?.isCollapsed === false ||
    event.target.closest("input, textarea, select, [contenteditable]")
  )
    return;
  const rel = { ArrowLeft: "prev", ArrowRight: "next" }[event.key];
  document.querySelector(`.turn a[rel="${rel}"]`)?.click();
});
