import { requireReviewer } from "./auth";
import { HttpError, json } from "./http";
import { addReview, listForReview, markPublished } from "./reviews";
import { createSuggestion, getSuggestion, listDecided } from "./suggestions";

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const call = `${request.method} ${url.pathname}`;

  if (call === "POST /api/suggestions") return createSuggestion(request, env);
  if (call === "GET /api/suggestions") return listDecided(env);
  const lookup = call.match(/^GET \/api\/suggestions\/([A-Z2-9]{8})$/);
  if (lookup?.[1]) return getSuggestion(lookup[1], env);

  if (url.pathname.startsWith("/api/review/")) {
    const reviewer = await requireReviewer(request, env);
    if (call === "GET /api/review/me") {
      return json({ email: reviewer.email, legal: Boolean(reviewer.is_legal), admin: Boolean(reviewer.is_admin) });
    }
    if (call === "GET /api/review/suggestions") {
      return listForReview(url.searchParams, reviewer, env);
    }
    const action = call.match(/^POST \/api\/review\/suggestions\/([A-Z2-9]{8})\/(review|publish)$/);
    if (action?.[1]) {
      const act = action[2] === "publish" ? markPublished : addReview;
      return act(action[1], request, reviewer, env);
    }
  }
  throw new HttpError(404, "Nothing here.");
}

export default {
  async fetch(request, env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message, field: error.field }, error.status);
      console.error(JSON.stringify({ event: "request_failed", path: new URL(request.url).pathname, message: String(error) }));
      return json({ error: "Something went wrong on our side. Try again in a few minutes." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
