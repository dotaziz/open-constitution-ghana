import { HttpError, json, readJson, requireSameOrigin } from "./http";

const KINDS: Record<string, { legal: boolean }> = {
  text: { legal: true },
  record: { legal: true },
  explanation: { legal: false },
  translation: { legal: false },
};
const LANGUAGES = new Set(["Twi", "Fante", "Ewe", "Ga", "Dagbani", "Dagaare", "Dangme", "Gonja", "Kasem", "Nzema", "Hausa", "Other"]);
const LEGAL_APPROVALS = 2;
const COMMUNITY_APPROVALS = 1;
const ID_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

interface Target {
  id: string;
  label: string;
  url: string;
}

function field(data: Record<string, unknown>, name: string, max: number, required?: string): string {
  const value = data[name] ?? "";
  if (typeof value !== "string") throw new HttpError(400, "Write this as text.", name);
  const text = value.trim();
  if (required && !text) throw new HttpError(400, required, name);
  if (text.length > max) throw new HttpError(400, `Keep this under ${max} characters.`, name);
  return text;
}

function sourceUrl(data: Record<string, unknown>, required: boolean): string {
  const text = field(data, "source", 500, required ? "Add a link that shows this is right." : undefined);
  if (!text) return "";
  const url = URL.parse(text);
  if (!url || !["https:", "http:"].includes(url.protocol)) {
    throw new HttpError(400, "Enter a full web address, starting with https://", "source");
  }
  return url.href;
}

async function findTarget(id: string, request: Request, env: Env): Promise<Target> {
  const response = await env.ASSETS.fetch(new URL("/targets.json", request.url));
  if (!response.ok) throw new Error(`targets.json returned ${response.status}`);
  const target = (await response.json<Target[]>()).find((item) => item.id === id);
  if (!target) throw new HttpError(400, "Choose the part of the Constitution this is about.", "target");
  return target;
}

async function checkHuman(token: string, ip: string, env: Env): Promise<void> {
  if (!env.TURNSTILE_SECRET_KEY) throw new Error("TURNSTILE_SECRET_KEY is not set");
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET_KEY, response: token, remoteip: ip || undefined }),
  });
  if (!response.ok) throw new Error(`Turnstile returned ${response.status}`);
  const result = await response.json<{ success: boolean }>();
  if (!result.success) throw new HttpError(400, "The spam check did not pass. Try it again.", "turnstile");
}

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => ID_ALPHABET[byte % ID_ALPHABET.length]).join("");
}

export async function createSuggestion(request: Request, env: Env): Promise<Response> {
  requireSameOrigin(request);
  const ip = request.headers.get("CF-Connecting-IP") ?? "";
  const { success } = await env.SUBMIT_LIMIT.limit({ key: ip || "unknown" });
  if (!success) throw new HttpError(429, "You have sent several suggestions. Wait a minute, then try again.");

  const data = await readJson(request);
  const attempt = field(data, "attempt", 36).toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(attempt)) {
    throw new HttpError(400, "Reload the form and try again.", "attempt");
  }
  const saved = await env.DB.prepare("SELECT id FROM suggestions WHERE submission_key = ?")
    .bind(attempt)
    .first<{ id: string }>();
  if (saved) return json({ id: saved.id }, 201);
  const kindName = field(data, "kind", 20);
  const kind = Object.hasOwn(KINDS, kindName) ? KINDS[kindName] : undefined;
  if (!kind) throw new HttpError(400, "Choose what you are suggesting.", "kind");
  const language = kindName === "translation" ? field(data, "language", 20, "Choose a language.") : "";
  if (language && !LANGUAGES.has(language)) throw new HttpError(400, "Choose a language from the list.", "language");
  const clause = field(data, "clause", 40);
  const proposal = field(data, "proposal", 6000, "Write your suggestion.");
  const reason = field(data, "reason", 2000, kind.legal ? "Say what is wrong or missing." : undefined);
  const source = sourceUrl(data, kind.legal);
  const credit = field(data, "credit", 80);
  const target = await findTarget(field(data, "target", 80), request, env);
  await checkHuman(field(data, "turnstile", 2048, "Complete the spam check."), ip, env);

  const id = newId();
  await env.DB.prepare(
    `INSERT INTO suggestions (id, kind, is_legal, target_id, target_label, target_url, clause, language,
       proposal, reason, source_url, credit_name, approvals_needed, created_at, submission_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (submission_key) DO NOTHING`,
  )
    .bind(
      id, kindName, Number(kind.legal), target.id, target.label, target.url, clause, language, proposal, reason,
      source, credit, kind.legal ? LEGAL_APPROVALS : COMMUNITY_APPROVALS, new Date().toISOString(), attempt,
    )
    .run();
  // A concurrent retry may have won the unique-key insert. Return only its public reference.
  const stored = await env.DB.prepare("SELECT id FROM suggestions WHERE submission_key = ?")
    .bind(attempt)
    .first<{ id: string }>();
  if (!stored) throw new Error("Suggestion insert did not persist");
  return json({ id: stored.id }, 201);
}

/** Pending and rejected suggestions never expose their text, so the public log cannot be used to publish abuse. */
const PUBLIC_COLUMNS = `id, kind, target_label, target_url, clause, language, status, created_at, decided_at, published_at,
  CASE WHEN status IN ('approved', 'published') THEN proposal END AS proposal,
  CASE WHEN status IN ('approved', 'published') THEN source_url END AS source_url,
  CASE WHEN status IN ('approved', 'published') THEN credit_name END AS credit_name,
  CASE WHEN status = 'rejected' THEN
    (SELECT note FROM reviews WHERE suggestion_id = suggestions.id AND verdict = 'reject') END AS rejection_reason`;

export async function listDecided(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT ${PUBLIC_COLUMNS} FROM suggestions WHERE status <> 'pending' ORDER BY decided_at DESC LIMIT 100`,
  ).all();
  return json({ suggestions: results });
}

export async function getSuggestion(id: string, env: Env): Promise<Response> {
  const row = await env.DB.prepare(`SELECT ${PUBLIC_COLUMNS} FROM suggestions WHERE id = ?`).bind(id).first();
  if (!row) throw new HttpError(404, "No suggestion has that reference. Check it and try again.");
  return json(row);
}
