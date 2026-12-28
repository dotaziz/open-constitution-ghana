const form = document.getElementById("filters");
const items = [...document.querySelectorAll("#proposals > li")].map((node) => ({
  node,
  text: node.textContent.toLowerCase(),
}));

function apply() {
  const words = form.elements.words.value.toLowerCase().split(/\s+/).filter(Boolean);
  const position = form.elements.position.value;
  const chapter = form.elements.chapter.value;
  let count = 0;
  for (const { node, text } of items) {
    const show =
      (!position || node.dataset.position === position) &&
      (!chapter || node.dataset.chapters.split(" ").includes(chapter)) &&
      words.every((word) => text.includes(word));
    node.hidden = !show;
    count += Number(show);
  }
  document.getElementById("shown").textContent = count
    ? `Showing ${count} of ${items.length}`
    : "Nothing matches. Try fewer words.";
  const url = new URL(location.href);
  for (const name of ["words", "position", "chapter"]) {
    const value = form.elements[name].value;
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  history.replaceState(null, "", url);
}
function restore() {
  const params = new URLSearchParams(location.search);
  for (const name of ["words", "position", "chapter"])
    form.elements[name].value = params.get(name) ?? "";
  apply();
}
for (const control of form.elements) control.disabled = false;
form.addEventListener("input", apply);
form.addEventListener("submit", (event) => event.preventDefault());
addEventListener("popstate", restore);
restore();
