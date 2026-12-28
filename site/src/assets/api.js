export class ApiError extends Error {
  constructor(message, field) {
    super(message);
    this.field = field;
  }
}

export async function api(path, body) {
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError("We could not reach the site. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw new ApiError(
      data?.error ?? "This part of the site is not available right now.",
      data?.field,
    );
  return data;
}

/** Builds elements from data without HTML strings, so contributed text can never run as code. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== ""));
  return node;
}

export const KINDS = {
  text: "Mistake in the text",
  record: "Something missing",
  explanation: "Explanation",
  translation: "Translation",
};
export const STATUSES = {
  pending: "Being reviewed",
  approved: "Approved, not yet on the site",
  published: "Published",
  rejected: "Not accepted",
};
export const day = (iso) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
export const sourceLink = (href) =>
  el("a", { href, rel: "nofollow noopener noreferrer", target: "_blank" }, href);

export const LANGUAGES = {
  Twi: "tw",
  Ewe: "ee",
  Ga: "gaa",
  Dagbani: "dag",
  Hausa: "ha",
  Fante: "fat",
  Dagaare: "dga",
  Dangme: "ada",
  Gonja: "gjn",
  Kasem: "xsm",
  Nzema: "nzi",
};
export const translationProps = (item) =>
  item.kind === "translation" && LANGUAGES[item.language] ? { lang: LANGUAGES[item.language] } : {};
