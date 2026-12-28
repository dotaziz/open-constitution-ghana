const holder = document.getElementById("search");
try {
  const bundlePath = new URL("../pagefind/", import.meta.url).pathname;
  await import(`${bundlePath}pagefind-ui.js`);
  let ui;
  function restore() {
    // Pagefind 1.6 ignores triggerSearch(""); rebuilding also restores an empty search.
    ui?.destroy();
    ui = new window.PagefindUI({
      element: "#search",
      bundlePath,
      baseUrl: new URL("../", import.meta.url).pathname,
      showImages: false,
      autofocus: true,
    });
    const query = new URLSearchParams(location.search).get("q");
    if (query) ui.triggerSearch(query);
  }
  function remember(query) {
    const url = new URL(location.href);
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    history.replaceState(null, "", url);
  }
  holder.addEventListener("input", (event) => {
    if (event.target.matches(".pagefind-ui__search-input")) remember(event.target.value);
  });
  holder.addEventListener("click", (event) => {
    if (event.target.closest(".pagefind-ui__search-clear")) remember("");
  });
  holder.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && event.target.matches(".pagefind-ui__search-input")) remember("");
  });
  addEventListener("popstate", restore);
  restore();
} catch {
  holder.textContent =
    "Search did not load. Reload the page, or browse by article from the home page.";
}
