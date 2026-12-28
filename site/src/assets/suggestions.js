import { KINDS, STATUSES, api, day, el, sourceLink, translationProps } from "./api.js";

function card(item) {
  return el(
    "article",
    { className: `suggestion ${item.status}` },
    el(
      "h3",
      {},
      el("a", { href: item.target_url }, item.target_label),
      item.clause && ` ${item.clause}`,
    ),
    el(
      "p",
      { className: "status" },
      `${KINDS[item.kind]}${item.language ? ` in ${item.language}` : ""}. ${STATUSES[item.status]}${item.decided_at ? `, ${day(item.decided_at)}` : ""}.`,
    ),
    item.proposal && el("blockquote", translationProps(item), item.proposal),
    item.rejection_reason && el("p", {}, `Reason: ${item.rejection_reason}`),
    item.source_url && el("p", {}, "Source: ", sourceLink(item.source_url)),
    item.credit_name && el("p", {}, `Suggested by ${item.credit_name}`),
  );
}

const result = document.getElementById("lookup-result");
let lookupGeneration = 0;
async function lookup(ref) {
  const generation = ++lookupGeneration;
  result.replaceChildren(el("p", { className: "status" }, "Checking your reference…"));
  result.setAttribute("aria-busy", "true");
  try {
    const item = await api(`suggestions/${encodeURIComponent(ref.trim().toUpperCase())}`);
    if (generation === lookupGeneration) result.replaceChildren(card(item));
  } catch (error) {
    if (generation === lookupGeneration)
      result.replaceChildren(el("p", { className: "form-error" }, error.message));
  } finally {
    if (generation === lookupGeneration) result.removeAttribute("aria-busy");
  }
}

const form = document.getElementById("lookup");
form.addEventListener("submit", (event) => {
  event.preventDefault();
  void lookup(form.elements.ref.value);
});
const ref = new URLSearchParams(location.search).get("ref");
if (ref) {
  form.elements.ref.value = ref;
  void lookup(ref);
}

const decisions = document.getElementById("decisions");
try {
  const { suggestions } = await api("suggestions");
  decisions.replaceChildren(
    ...(suggestions.length
      ? suggestions.map(card)
      : [el("p", {}, "No decisions yet. Yours could be the first.")]),
  );
} catch (error) {
  decisions.replaceChildren(el("p", { className: "form-error" }, error.message));
}
