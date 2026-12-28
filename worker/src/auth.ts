import { createRemoteJWKSet, jwtVerify } from "jose";
import { HttpError } from "./http";

export interface Reviewer {
  id: number;
  email: string;
  is_legal: number;
  is_admin: number;
}

async function signedInEmail(request: Request, env: Env): Promise<string> {
  const { hostname } = new URL(request.url);
  if (env.ENVIRONMENT === "development" && ["localhost", "127.0.0.1"].includes(hostname) && env.DEV_REVIEWER_EMAIL) {
    return env.DEV_REVIEWER_EMAIL;
  }
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    throw new HttpError(503, "Reviewer sign-in has not been set up yet.");
  }

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) throw new HttpError(401, "Sign in to review suggestions.");
  try {
    const keys = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", env.ACCESS_TEAM_DOMAIN));
    const { payload } = await jwtVerify(token, keys, { issuer: env.ACCESS_TEAM_DOMAIN, audience: env.ACCESS_AUD });
    if (typeof payload.email === "string") return payload.email;
  } catch (error) {
    console.warn(JSON.stringify({ event: "access_token_rejected", message: String(error) }));
  }
  throw new HttpError(401, "Your sign-in has expired. Sign in again.");
}

export async function requireReviewer(request: Request, env: Env): Promise<Reviewer> {
  const email = await signedInEmail(request, env);
  const reviewer = await env.DB.prepare(
    "SELECT id, email, is_legal, is_admin FROM reviewers WHERE email = ? AND active = 1",
  )
    .bind(email)
    .first<Reviewer>();
  if (!reviewer) throw new HttpError(403, "This account is not on the list of reviewers.");
  return reviewer;
}
