import { KINDS, api, day, el, sourceLink, translationProps } from "./api.js";

const queue = document.getElementById("queue");
const EMPTY = {
  pending: "Nothing is waiting for your review.",
  approved: "Nothing is waiting to be published.",
  published: "Nothing has been published yet.",
  rejected: "Nothing has been rejected.",
};
let reviewer;
let status = "pending";
let view = "actionable";
let generation = 0;
let viewGeneration = 0;
let cursor = null;
const message = document.getElementById("queue-message");
const more = document.getElementById("more");
const emptyMessage = () =>
  status === "pending" && view === "other" ? "No other suggestions are waiting." : EMPTY[status];

/** Reads the current wording from the site's own page, so reviewers compare against what the public sees. */
async function currentText(item) {
  const url = new URL(item.target_url, location.origin);
  const response = await fetch(url.pathname);
  if (!response.ok) throw new Error("The current text did not load. Open the page instead.");
  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  const scope = url.hash ? page.getElementById(url.hash.slice(1)) : page;
  const law = scope?.querySelector(".law");
  if (!law) throw new Error("The current text did not load. Open the page instead.");
  return document.importNode(law, true);
}

function decisionForm(item) {
  if (item.my_verdict)
    return el(
      "p",
      { className: "status" },
      `You chose to ${item.my_verdict} this. It needs another reviewer.`,
    );
  if (item.is_legal && !reviewer.legal)
    return el("p", { className: "status" }, "A legal reviewer must decide this one.");

  const error = el("p", { className: "form-error", role: "alert" });
  const note = el("textarea", { rows: 2, maxLength: 1000, id: `note-${item.id}` });
  const independent = el("input", { type: "checkbox", id: `own-${item.id}` });
  const buttons = [
    ["approve", "Approve"],
    ["reject", "Reject"],
  ].map(([verdict, label]) =>
    el(
      "button",
      {
        type: "button",
        className: verdict === "reject" ? "quiet" : "",
        onclick: () =>
          act(
            () =>
              api(`review/suggestions/${item.id}/review`, {
                verdict,
                note: note.value,
                independent: independent.checked,
              }),
            buttons,
            error,
          ),
      },
      label,
    ),
  );
  return el(
    "div",
    { className: "decide" },
    el(
      "label",
      { htmlFor: note.id },
      "Note ",
      el("small", {}, "Needed to reject. The public will see it"),
    ),
    note,
    el(
      "label",
      { className: "choice", htmlFor: independent.id },
      independent,
      el("span", {}, "This is not my own suggestion"),
    ),
    error,
    el("div", { className: "buttons" }, ...buttons),
  );
}

async function act(request, buttons, error) {
  const wanted = viewGeneration;
  const completed = error.closest("article");
  const hadFocus = completed.contains(document.activeElement);
  error.textContent = "";
  for (const button of buttons) button.disabled = true;
  try {
    const result = await request();
    if (wanted !== viewGeneration || !completed.isConnected) return;
    const moveFocus =
      completed.contains(document.activeElement) ||
      (hadFocus && document.activeElement === document.body);
    const next = completed.nextElementSibling ?? completed.previousElementSibling;
    completed.remove();
    message.textContent =
      result.status === "pending" ? "Your review was saved. Another reviewer is needed." : "Saved.";
    if (!queue.children.length)
      message.textContent += cursor ? " Load more suggestions to continue." : ` ${emptyMessage()}`;
    if (moveFocus) (next?.querySelector("h2") ?? message).focus();
  } catch (problem) {
    if (wanted !== viewGeneration || !completed.isConnected) return;
    error.textContent = problem.message;
    for (const button of buttons) button.disabled = false;
  }
}

function publishForm(item) {
  if (!reviewer.admin) return null;
  const error = el("p", { className: "form-error", role: "alert" });
  const button = el(
    "button",
    {
      type: "button",
      onclick: () => act(() => api(`review/suggestions/${item.id}/publish`, {}), [button], error),
    },
    "Mark as published",
  );
  return el(
    "div",
    { className: "decide" },
    el("p", {}, "Update the site’s data first, then mark this as published."),
    error,
    button,
  );
}

function card(item) {
  const current = el("div", {}, el("p", { className: "status" }, "Loading the current text…"));
  const compare = el(
    "details",
    {
      className: "current",
      ontoggle: async () => {
        if (!compare.open || compare.dataset.loaded) return;
        compare.dataset.loaded = "loading";
        current.replaceChildren(el("p", { className: "status" }, "Loading the current text…"));
        try {
          current.replaceChildren(await currentText(item));
          compare.dataset.loaded = "yes";
        } catch (problem) {
          delete compare.dataset.loaded;
          current.replaceChildren(el("p", { className: "form-error" }, problem.message));
        }
      },
    },
    el("summary", {}, "Current text"),
    current,
  );
  return el(
    "article",
    { className: "suggestion" },
    el(
      "h2",
      { tabIndex: -1 },
      el("a", { href: item.target_url }, item.target_label),
      item.clause && ` ${item.clause}`,
    ),
    el(
      "p",
      { className: "status" },
      `${KINDS[item.kind]}${item.language ? ` in ${item.language}` : ""}. Sent ${day(item.created_at)}. ${item.approvals} of ${item.approvals_needed} approvals.`,
    ),
    el("h3", {}, "Suggestion"),
    el("blockquote", translationProps(item), item.proposal),
    item.reason && el("h3", {}, "Reason given"),
    item.reason && el("p", {}, item.reason),
    item.source_url && el("p", {}, "Source: ", sourceLink(item.source_url)),
    item.notes && el("h3", {}, "Reviewer notes"),
    item.notes && el("p", { className: "notes" }, item.notes),
    compare,
    item.status === "pending" ? decisionForm(item) : null,
    item.status === "approved" ? publishForm(item) : null,
  );
}

async function load(append = false) {
  const wanted = ++generation;
  const params = new URLSearchParams({ status, view });
  if (append && cursor) params.set("cursor", cursor);
  if (!append) {
    viewGeneration++;
    queue.replaceChildren();
    cursor = null;
  }
  queue.inert = true;
  queue.setAttribute("aria-busy", "true");
  more.disabled = true;
  more.hidden = !append;
  message.textContent = "Loading suggestions…";
  try {
    const { suggestions, next_cursor } = await api(`review/suggestions?${params}`);
    if (wanted !== generation) return;
    const cards = suggestions.map(card);
    queue.append(...cards);
    cursor = next_cursor;
    more.hidden = !cursor;
    message.textContent = queue.children.length ? "" : emptyMessage();
    if (append) {
      message.textContent = `${suggestions.length} more suggestions loaded.`;
      queue.inert = false;
      (cards[0]?.querySelector("h2") ?? message).focus();
    }
  } catch (error) {
    if (wanted !== generation) return;
    message.textContent = error.message;
    // Keep the same cursor so a failed page request can be retried.
    more.hidden = false;
    more.textContent = "Try loading again";
  } finally {
    if (wanted === generation) {
      queue.inert = false;
      queue.removeAttribute("aria-busy");
      more.disabled = false;
    }
  }
}
more.addEventListener("click", () => {
  more.textContent = "Load more";
  void load(Boolean(cursor));
});

const who = document.getElementById("who");
try {
  reviewer = await api("review/me");
  const role = [reviewer.legal ? "legal reviewer" : "moderator", reviewer.admin && "administrator"]
    .filter(Boolean)
    .join(" and ");
  who.textContent = `Signed in as ${reviewer.email}, ${role}.`;
  document.getElementById("desk").hidden = false;
  const tabs = document.querySelectorAll("[data-status]");
  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      status = tab.dataset.status;
      view = tab.dataset.view ?? "actionable";
      more.textContent = "Load more";
      for (const other of tabs) other.setAttribute("aria-pressed", String(other === tab));
      void load();
    });
  }
  await load();
} catch (error) {
  who.textContent = error.message;
}
