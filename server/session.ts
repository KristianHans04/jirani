import { z } from "zod";
import {
  conversationScopeSchema,
  type ConversationScope,
} from "../src/domain/types";
import { HttpError } from "./http";
import { reserveSessionCreation } from "./quota";

const SESSION_DURATION = 7_200_000;
const randomIdentifier = /^[0-9a-f]{64}$/;
const encoder = new TextEncoder();

export interface SessionSettings {
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_SITE_KEY?: string;
  REQUIRE_TURNSTILE?: string;
  PRESENTER_ACCESS_CODE?: string;
  RATE_LIMIT_SECRET?: string;
}

export const sessionRequestSchema = z.strictObject({
  scenarioId: conversationScopeSchema,
  challengeToken: z.string().min(1).max(2048).optional(),
  presenterCode: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{36,128}$/)
    .optional(),
});

type SessionRequest = z.infer<typeof sessionRequestSchema>;
export type Tier = "guided" | "public" | "presenter";

interface SessionRow {
  id: string;
  browser_id: string;
  scenario_id: ConversationScope;
  tier: Tier;
  safety_active: number;
}

function hex(data: Uint8Array) {
  return Array.from(data, (value) => value.toString(16).padStart(2, "0")).join(
    "",
  );
}

function token() {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

async function digest(value: string) {
  return hex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(value)),
    ),
  );
}

async function matchCode(provided: string, configured: string) {
  const [left, right] = await Promise.all([
    digest(provided),
    digest(configured),
  ]);
  let difference = 0;
  for (let index = 0; index < left.length; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function cookieName(request: Request) {
  return new URL(request.url).protocol === "https:"
    ? "__Host-jirani"
    : "jirani_local";
}

function cookie(request: Request, value: string, maxAge: number) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${cookieName(request)}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Strict${secure}`;
}

function cookieToken(request: Request) {
  const name = cookieName(request);
  const pair = request.headers
    .get("Cookie")
    ?.split(";")
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith(`${name}=`));
  const value = pair?.slice(name.length + 1);
  return value && randomIdentifier.test(value) ? value : null;
}

export function getTurnstileSiteKey(env: SessionSettings) {
  return env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SITE_KEY
    ? env.TURNSTILE_SITE_KEY
    : null;
}

async function validateChallenge(
  request: Request,
  response: string,
  secret: string,
) {
  try {
    const result = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret, response }),
        redirect: "error",
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!result.ok) return false;
    const data: unknown = await result.json();
    const schema = z.object({
      success: z.literal(true),
      hostname: z.string(),
      action: z.literal("jirani_session"),
    });
    const verified = schema.safeParse(data);
    return (
      verified.success &&
      verified.data.hostname === new URL(request.url).hostname
    );
  } catch {
    return false;
  }
}

async function getNetworkKey(request: Request, secret?: string) {
  const ip = request.headers.get("CF-Connecting-IP");
  if (!secret || !ip) return undefined;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const day = Math.floor(Date.now() / 86_400_000);
  const hash = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${day}:${ip}`),
  );
  return hex(new Uint8Array(hash));
}

export async function createSession(
  request: Request,
  db: D1Database,
  env: SessionSettings,
  input: SessionRequest,
) {
  const currentBrowser = cookieToken(request);
  const browser = currentBrowser ?? token();
  const [browserId, networkKey] = await Promise.all([
    digest(browser),
    getNetworkKey(request, env.RATE_LIMIT_SECRET),
  ]);
  if (!(await reserveSessionCreation(db, browserId, networkKey))) {
    throw new HttpError(429, "slow_down", { "Retry-After": "60" });
  }

  let tier: Tier =
    env.REQUIRE_TURNSTILE === "true" && env.TURNSTILE_SECRET_KEY
      ? "guided"
      : "public";
  if (input.presenterCode && env.PRESENTER_ACCESS_CODE) {
    if (await matchCode(input.presenterCode, env.PRESENTER_ACCESS_CODE))
      tier = "presenter";
  }
  if (
    tier === "guided" &&
    getTurnstileSiteKey(env) &&
    input.challengeToken &&
    env.TURNSTILE_SECRET_KEY
  ) {
    if (
      await validateChallenge(
        request,
        input.challengeToken,
        env.TURNSTILE_SECRET_KEY,
      )
    )
      tier = "public";
  }

  const csrf = token();
  const id = await digest(csrf);
  const oldCsrf = request.headers.get("x-jirani-csrf");
  const previousId =
    currentBrowser && oldCsrf && randomIdentifier.test(oldCsrf)
      ? await digest(oldCsrf)
      : null;
  const now = Date.now();
  const create = db
    .prepare(
      `INSERT INTO demo_sessions (id, browser_id, scenario_id, tier, expires_at, safety_active)
     VALUES (?, ?, ?, ?, ?, COALESCE((
       SELECT safety_active FROM demo_sessions
       WHERE id = ? AND browser_id = ? AND scenario_id = ? AND expires_at > ?
     ), 0))`,
    )
    .bind(
      id,
      browserId,
      input.scenarioId,
      tier,
      now + SESSION_DURATION,
      previousId,
      browserId,
      input.scenarioId,
      now,
    );
  if (previousId) {
    await db.batch([
      create,
      db
        .prepare("DELETE FROM demo_sessions WHERE id = ? AND browser_id = ?")
        .bind(previousId, browserId),
    ]);
  } else {
    await create.run();
  }
  return {
    payload: {
      session: true,
      csrf,
      challengeRequired: tier === "guided",
      presenter: tier === "presenter",
    },
    cookie: cookie(request, browser, SESSION_DURATION / 1000),
  };
}

export async function requireSession(
  request: Request,
  db: D1Database,
): Promise<SessionRow> {
  const browser = cookieToken(request);
  const csrf = request.headers.get("x-jirani-csrf");
  if (!browser || !csrf || !randomIdentifier.test(csrf))
    throw new HttpError(401, "session_required");
  const [id, browserId] = await Promise.all([digest(csrf), digest(browser)]);
  const row = await db
    .prepare(
      "SELECT id, browser_id, scenario_id, tier, safety_active FROM demo_sessions WHERE id = ? AND browser_id = ? AND expires_at > ?",
    )
    .bind(id, browserId, Date.now())
    .first<SessionRow>();
  if (!row) throw new HttpError(401, "session_required");
  return row;
}

export async function resetSession(db: D1Database, session: SessionRow) {
  await db
    .prepare("DELETE FROM demo_sessions WHERE id = ? AND browser_id = ?")
    .bind(session.id, session.browser_id)
    .run();
}

export async function activateSafety(db: D1Database, session: SessionRow) {
  await db
    .prepare(
      "UPDATE demo_sessions SET safety_active = 1 WHERE id = ? AND browser_id = ?",
    )
    .bind(session.id, session.browser_id)
    .run();
}
