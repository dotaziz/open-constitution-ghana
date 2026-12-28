import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import worker from "../src/index";

const ORIGIN = "http://localhost";
const TEAM = "https://team.example.test";
const AUD = "audience";
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let turnstilePasses = true;
let ip = 0;

beforeAll(async () => {
  await applyD1Migrations(env.DB, (env as unknown as { TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] }).TEST_MIGRATIONS);
  keys = await generateKeyPair("RS256");
});

beforeEach(async () => {
  turnstilePasses = true;
  await env.DB.batch(["reviews", "suggestions", "reviewers"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
  await env.DB.batch(
    ([["legal1", 1, 0, 1], ["legal2", 1, 0, 1], ["moderator", 0, 0, 1], ["admin", 0, 1, 1], ["former", 1, 1, 0]] as const).map((row) =>
      env.DB.prepare("INSERT INTO reviewers (email, is_legal, is_admin, active) VALUES (? || '@example.test', ?, ?, ?)").bind(...row),
    ),
  );
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: "k1", alg: "RS256" };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith(TEAM)) return Response.json({ keys: [jwk] });
    if (url.includes("turnstile")) return Response.json({ success: turnstilePasses });
    throw new Error(`Unexpected request to ${url}`);
  });
});
afterEach(() => vi.restoreAllMocks());

const token = (email: string, audience = AUD) =>
  new SignJWT({ email }).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(TEAM).setAudience(audience).setExpirationTime("5m").sign(keys.privateKey);

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const request = new Request(ORIGIN + path, {
    method,
    headers: { Origin: ORIGIN, "Content-Type": "application/json", "CF-Connecting-IP": `192.0.2.${++ip % 250}`, ...headers },
    body: body === undefined ? undefined : JSON.stringify(path === "/api/suggestions" && method === "POST" ? { attempt: crypto.randomUUID(), ...(body as object) } : body),
  });
  const response = await worker.fetch(request as Parameters<typeof worker.fetch>[0], { ...env, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD });
  return { status: response.status, data: await response.json<any>() };
}
const as = async (name: string, method: string, path: string, body?: unknown) =>
  call(method, path, body, { "Cf-Access-Jwt-Assertion": await token(`${name}@example.test`) });

const legal = { kind: "text", target: "art/166", clause: "(1)", proposal: "eighteen", reason: "Act 527", source: "https://example.test/act", turnstile: "t" };
const community = { kind: "translation", language: "Twi", target: "art/1", proposal: "Ɔman yi mmara", turnstile: "t" };
const submit = async (body: object) => (await call("POST", "/api/suggestions", body)).data.id as string;
const vote = (name: string, id: string, verdict = "approve", note = "") =>
  as(name, "POST", `/api/review/suggestions/${id}/review`, { verdict, note, independent: true });

test("a legal suggestion needs a reason and a real web link", async () => {
  expect((await call("POST", "/api/suggestions", { ...legal, source: "" })).data.field).toBe("source");
  expect((await call("POST", "/api/suggestions", { ...legal, source: "javascript:alert(1)" })).data.field).toBe("source");
  expect((await call("POST", "/api/suggestions", { ...legal, reason: " " })).data.field).toBe("reason");
  expect((await call("POST", "/api/suggestions", { ...legal, target: "art/300" })).data.field).toBe("target");
  expect((await call("POST", "/api/suggestions", { ...legal, kind: "constructor" })).data.field).toBe("kind");
});

test("spam checks, other sites and oversized bodies are refused", async () => {
  turnstilePasses = false;
  expect((await call("POST", "/api/suggestions", legal)).data.field).toBe("turnstile");
  turnstilePasses = true;
  expect((await call("POST", "/api/suggestions", legal, { Origin: "https://evil.test" })).status).toBe(403);
  expect((await call("POST", "/api/suggestions", { ...legal, extra: "x".repeat(40_000) })).status).toBe(413);
});

test("one address cannot flood the queue", async () => {
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await call("POST", "/api/suggestions", legal, { "CF-Connecting-IP": "203.0.113.9" })).status);
  expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
});

test("the legal record changes only after two different legal reviewers approve", async () => {
  const id = await submit(legal);
  expect((await vote("moderator", id)).status).toBe(403);
  expect((await vote("admin", id)).status).toBe(403);
  expect((await vote("legal1", id)).data.status).toBe("pending");
  expect((await vote("legal1", id)).status).toBe(409);
  expect((await vote("legal2", id)).data.status).toBe("approved");
});

test("two approvals at the same moment still decide it", async () => {
  const id = await submit(legal);
  await Promise.all([vote("legal1", id), vote("legal2", id)]);
  expect((await call("GET", `/api/suggestions/${id}`)).data.status).toBe("approved");
});

test("community content needs one approval", async () => {
  const id = await submit(community);
  expect((await vote("moderator", id)).data.status).toBe("approved");
});

test("a rejection needs a public reason and hides the suggested text", async () => {
  const id = await submit(legal);
  expect((await vote("legal1", id, "reject")).data.field).toBe("note");
  expect((await vote("legal1", id, "reject", "The scan shows otherwise.")).data.status).toBe("rejected");
  expect((await vote("legal2", id)).status).toBe(409);
  const [item] = (await call("GET", "/api/suggestions")).data.suggestions;
  expect(item).toMatchObject({ id, proposal: null, source_url: null, rejection_reason: "The scan shows otherwise." });
});

test("pending text stays private", async () => {
  const id = await submit({ ...legal, credit: "Ama" });
  expect((await call("GET", "/api/suggestions")).data.suggestions).toEqual([]);
  expect((await call("GET", `/api/suggestions/${id}`)).data).toMatchObject({ status: "pending", proposal: null, credit_name: null });
});

test("reviewers must confirm independence", async () => {
  const id = await submit(legal);
  const { data } = await as("legal1", "POST", `/api/review/suggestions/${id}/review`, { verdict: "approve" });
  expect(data.field).toBe("independent");
});

test("only administrators publish, and only approved suggestions", async () => {
  const id = await submit(community);
  const path = `/api/review/suggestions/${id}/publish`;
  expect((await as("admin", "POST", path, {})).status).toBe(409);
  await vote("moderator", id);
  expect((await as("moderator", "POST", path, {})).status).toBe(403);
  expect((await as("admin", "POST", path, {})).data.status).toBe("published");
});

test("the review area is closed to everyone else", async () => {
  const path = "/api/review/suggestions";
  expect((await call("GET", path)).status).toBe(401);
  expect((await as("former", "GET", path)).status).toBe(403);
  expect((await as("stranger", "GET", path)).status).toBe(403);
  const wrongAudience = await token("legal1@example.test", "other-app");
  expect((await call("GET", path, undefined, { "Cf-Access-Jwt-Assertion": wrongAudience })).status).toBe(401);
});

test("the local test account does nothing outside localhost or development", async () => {
  const settings = { ...env, DEV_REVIEWER_EMAIL: "legal1@example.test", ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" };
  const open = async (url: string, ENVIRONMENT: string) =>
    (await worker.fetch(new Request(`${url}/api/review/me`) as Parameters<typeof worker.fetch>[0], { ...settings, ENVIRONMENT })).status;
  expect(await open("http://localhost", "development")).toBe(200);
  expect(await open("https://site.example.test", "development")).toBe(503);
  expect(await open("http://localhost", "production")).toBe(503);
});

test("submission UUIDs are validated and retries expose only the saved reference", async () => {
  expect((await call("POST", "/api/suggestions", { ...legal, attempt: "bad" })).data.field).toBe(
    "attempt",
  );
  const attempt = crypto.randomUUID();
  const first = await call("POST", "/api/suggestions", { ...legal, attempt });
  turnstilePasses = false;
  const repeat = await call("POST", "/api/suggestions", {
    ...legal,
    attempt,
    proposal: "edited with the old key",
  });
  expect(repeat.data).toEqual({ id: first.data.id });
  expect(
    (
      await env.DB.prepare("SELECT proposal FROM suggestions WHERE id = ?")
        .bind(first.data.id)
        .first<{ proposal: string }>()
    )?.proposal,
  ).toBe(legal.proposal);
  expect(
    (await env.DB.prepare("SELECT count(*) AS n FROM suggestions").first<{ n: number }>())?.n,
  ).toBe(1);
});

test("concurrent retries create one suggestion and edited contents with a new UUID are saved", async () => {
  const attempt = crypto.randomUUID();
  const results = await Promise.all(
    Array.from({ length: 3 }, () => call("POST", "/api/suggestions", { ...legal, attempt })),
  );
  expect(new Set(results.map((result) => result.data.id)).size).toBe(1);
  expect(results.every((result) => result.status === 201)).toBe(true);
  const validations = vi.mocked(fetch).mock.calls.filter(([input]) => String(input).includes("turnstile"));
  expect(validations.length).toBeGreaterThan(0);
  // Reusing one key across different spam check tokens could replay an earlier failure.
  for (const [, init] of validations) expect(JSON.parse(String(init?.body))).not.toHaveProperty("idempotency_key");
  const edited = await submit({ ...legal, attempt: crypto.randomUUID(), proposal: "nineteen" });
  expect(edited).not.toBe(results[0]!.data.id);
  expect(
    (await env.DB.prepare("SELECT count(*) AS n FROM suggestions").first<{ n: number }>())?.n,
  ).toBe(2);
  expect(
    (
      await env.DB.prepare("SELECT proposal FROM suggestions WHERE id = ?")
        .bind(edited)
        .first<{ proposal: string }>()
    )?.proposal,
  ).toBe("nineteen");
});

test("review pagination reaches every row once even with identical timestamps", async () => {
  const id = await submit(community);
  await env.DB.batch(
    Array.from({ length: 104 }, (_, i) =>
      env.DB.prepare(
        `INSERT INTO suggestions (id, kind, is_legal, target_id, target_label, target_url, proposal, approvals_needed, created_at)
     SELECT ?, kind, is_legal, target_id, target_label, target_url, proposal, approvals_needed, created_at FROM suggestions WHERE id = ?`,
      ).bind(`PAGE${String(i).padStart(4, "0")}`, id),
    ),
  );
  const first = await as("moderator", "GET", "/api/review/suggestions");
  expect(first.data.suggestions).toHaveLength(100);
  const second = await as(
    "moderator",
    "GET",
    `/api/review/suggestions?cursor=${encodeURIComponent(first.data.next_cursor)}`,
  );
  expect(second.data.suggestions).toHaveLength(5);
  expect(second.data.next_cursor).toBeNull();
  expect(
    new Set(
      [...first.data.suggestions, ...second.data.suggestions].map(
        (item: { id: string }) => item.id,
      ),
    ).size,
  ).toBe(105);
  expect((await as("moderator", "GET", "/api/review/suggestions?cursor=bad")).status).toBe(400);
});

test("the default pending view includes only work the reviewer can act on", async () => {
  const law = await submit(legal);
  const translation = await submit(community);
  await vote("legal1", law);
  const waiting = (name: string, view = "actionable") =>
    as(name, "GET", `/api/review/suggestions?view=${view}`);
  expect((await waiting("legal1")).data.suggestions.map((item: { id: string }) => item.id)).toEqual(
    [translation],
  );
  expect(
    (await waiting("legal2")).data.suggestions.map((item: { id: string }) => item.id).sort(),
  ).toEqual([law, translation].sort());
  expect(
    (await waiting("moderator")).data.suggestions.map((item: { id: string }) => item.id),
  ).toEqual([translation]);
  expect(
    (await waiting("moderator", "other")).data.suggestions.map((item: { id: string }) => item.id),
  ).toEqual([law]);
  expect(
    (await waiting("legal1", "other")).data.suggestions.map((item: { id: string }) => item.id),
  ).toEqual([law]);
});

test("reviewed legal work cannot hide actionable suggestions beyond the first hundred", async () => {
  const law = await submit(legal);
  await vote("legal1", law);
  const legal1 = await env.DB.prepare(
    "SELECT id FROM reviewers WHERE email = 'legal1@example.test'",
  ).first<{ id: number }>();
  for (let i = 0; i < 100; i++) {
    const id = `HOLD${String(i).padStart(4, "0")}`;
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO suggestions (id, kind, is_legal, target_id, target_label, target_url, proposal, approvals_needed, created_at)
        SELECT ?, kind, is_legal, target_id, target_label, target_url, proposal, approvals_needed, created_at FROM suggestions WHERE id = ?`).bind(
        id,
        law,
      ),
      env.DB.prepare(
        "INSERT INTO reviews (suggestion_id, reviewer_id, verdict, created_at) VALUES (?, ?, 'approve', ?)",
      ).bind(id, legal1!.id, new Date().toISOString()),
    ]);
  }
  const translation = await submit(community);
  for (const name of ["legal1", "moderator"]) {
    expect(
      (await as(name, "GET", "/api/review/suggestions")).data.suggestions.map(
        (item: { id: string }) => item.id,
      ),
    ).toEqual([translation]);
  }
});
