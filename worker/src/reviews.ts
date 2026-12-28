import type { Reviewer } from "./auth";
import { HttpError, json, readJson, requireSameOrigin } from "./http";

const STATUSES = new Set(["pending", "approved", "rejected", "published"]);

export async function listForReview(
  params: URLSearchParams,
  reviewer: Reviewer,
  env: Env,
): Promise<Response> {
  const status = params.get("status") ?? "pending";
  const view = params.get("view") ?? "actionable";
  if (!STATUSES.has(status)) throw new HttpError(400, "Unknown status.");
  if (view !== "actionable" && view !== "other") throw new HttpError(400, "Unknown review view.");
  let cursor: [string, string] = ["", ""];
  if (params.has("cursor")) {
    try {
      const value: unknown = JSON.parse(params.get("cursor")!);
      if (
        !Array.isArray(value) ||
        value.length !== 2 ||
        typeof value[0] !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value[0]) ||
        typeof value[1] !== "string" ||
        !/^[A-Z0-9]{8}$/.test(value[1])
      )
        throw new Error("Invalid cursor");
      cursor = [value[0], value[1]];
    } catch {
      throw new HttpError(400, "Invalid review cursor.");
    }
  }
  const actionable = `(s.is_legal = 0 OR ?3 = 1) AND NOT EXISTS
    (SELECT 1 FROM reviews r WHERE r.suggestion_id = s.id AND r.reviewer_id = ?1)`;
  const filter = `AND (?2 <> 'pending' OR ${view === "other" ? "NOT" : ""} (${actionable}))`;
  const { results } = await env.DB.prepare(
    `SELECT s.*,
       (SELECT count(*) FROM reviews r WHERE r.suggestion_id = s.id AND r.verdict = 'approve') AS approvals,
       (SELECT verdict FROM reviews r WHERE r.suggestion_id = s.id AND r.reviewer_id = ?1) AS my_verdict,
       (SELECT group_concat(note, char(10)) FROM reviews r WHERE r.suggestion_id = s.id AND note <> '') AS notes
     FROM suggestions s WHERE s.status = ?2 ${filter}
       AND (?4 = '' OR (s.created_at, s.id) > (?4, ?5))
     ORDER BY s.created_at, s.id LIMIT 101`,
  )
    .bind(reviewer.id, status, reviewer.is_legal, ...cursor)
    .all<{ created_at: string; id: string }>();
  const suggestions = results.slice(0, 100);
  const last = suggestions.at(-1);
  return json({
    suggestions,
    next_cursor: results.length > 100 && last ? JSON.stringify([last.created_at, last.id]) : null,
  });
}

export async function addReview(id: string, request: Request, reviewer: Reviewer, env: Env): Promise<Response> {
  requireSameOrigin(request);
  const { verdict, note = "", independent } = await readJson(request);
  if (verdict !== "approve" && verdict !== "reject") throw new HttpError(400, "Choose approve or reject.");
  if (typeof note !== "string" || note.length > 1000) throw new HttpError(400, "Keep the note under 1000 characters.", "note");
  if (verdict === "reject" && !note.trim()) {
    throw new HttpError(400, "Give a reason. The contributor and the public will see it.", "note");
  }
  if (independent !== true) throw new HttpError(400, "Confirm that this is not your own suggestion.", "independent");

  const suggestion = await env.DB.prepare("SELECT is_legal FROM suggestions WHERE id = ?")
    .bind(id)
    .first<{ is_legal: number }>();
  if (!suggestion) throw new HttpError(404, "That suggestion no longer exists.");
  if (suggestion.is_legal && !reviewer.is_legal) {
    throw new HttpError(403, "Only a legal reviewer can decide changes to the legal record.");
  }

  // A batch is one transaction, so two reviewers voting together cannot both miss the deciding vote.
  const now = new Date().toISOString();
  const [inserted] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO reviews (suggestion_id, reviewer_id, verdict, note, created_at)
       SELECT id, ?, ?, ?, ? FROM suggestions WHERE id = ? AND status = 'pending'
       ON CONFLICT DO NOTHING`,
    ).bind(reviewer.id, verdict, note.trim(), now, id),
    env.DB.prepare(
      `UPDATE suggestions SET status = 'rejected', decided_at = ?1 WHERE id = ?2 AND status = 'pending'
       AND EXISTS (SELECT 1 FROM reviews WHERE suggestion_id = ?2 AND verdict = 'reject')`,
    ).bind(now, id),
    env.DB.prepare(
      `UPDATE suggestions SET status = 'approved', decided_at = ?1 WHERE id = ?2 AND status = 'pending'
       AND (SELECT count(*) FROM reviews WHERE suggestion_id = ?2 AND verdict = 'approve') >= approvals_needed`,
    ).bind(now, id),
  ]);
  if (!inserted?.meta.changes) throw new HttpError(409, "You have already reviewed this, or it has been decided.");

  const row = await env.DB.prepare("SELECT status FROM suggestions WHERE id = ?").bind(id).first();
  return json(row);
}

export async function markPublished(id: string, request: Request, reviewer: Reviewer, env: Env): Promise<Response> {
  requireSameOrigin(request);
  if (!reviewer.is_admin) throw new HttpError(403, "Only an administrator can mark a suggestion as published.");
  const { meta } = await env.DB.prepare(
    "UPDATE suggestions SET status = 'published', published_at = ? WHERE id = ? AND status = 'approved'",
  )
    .bind(new Date().toISOString(), id)
    .run();
  if (!meta.changes) throw new HttpError(409, "Only an approved suggestion can be marked as published.");
  return json({ status: "published" });
}
