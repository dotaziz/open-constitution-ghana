const key = document.getElementById("key");
const loom = document.getElementById("loom");
const readout = document.getElementById("readout");

function highlight(value) {
  const button = [...key.children].find((item) => item.dataset.show === value);
  for (const other of key.children) other.setAttribute("aria-pressed", String(other === button));
  if (button) loom.dataset.show = value;
  else delete loom.dataset.show;
  const url = new URL(location.href);
  if (button) url.searchParams.set("show", value);
  else url.searchParams.delete("show");
  history.replaceState(null, "", url);
}
function restore() {
  highlight(new URLSearchParams(location.search).get("show"));
}
key.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const on = button.getAttribute("aria-pressed") !== "true";
  highlight(on ? button.dataset.show : "");
});
addEventListener("popstate", restore);
restore();

function describe(event) {
  const cell = event.target.closest(".cell");
  if (cell) readout.textContent = `${cell.textContent}. ${cell.dataset.title}`;
}
loom.addEventListener("pointerover", describe);
loom.addEventListener("focusin", describe);
