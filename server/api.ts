import { z } from "zod";
import { intentNeedsSupport, safetyReply } from "../src/domain/guided";
import { intentIdSchema, safetyIntent } from "../src/domain/intents";
import {
  conversationScopeSchema,
  syntheticContextSchema,
  type Activity,
  type SupportResource,
} from "../src/domain/types";
import { checkOrigin, HttpError, json, readJson } from "./http";
import { converse, type ProviderSettings } from "./providers";
import { cleanupExpired, reserveTranscribe, reserveTurn } from "./quota";
import {
  activateSafety,
  createSession,
  getTurnstileSiteKey,
  requireSession,
  resetSession,
  sessionRequestSchema,
  type SessionSettings,
} from "./session";

export interface Env extends ProviderSettings, SessionSettings {
  DB: D1Database;
}

const historyEntrySchema = z.object({
  from: z.enum(["user", "jirani"]),
  text: z.string().max(400),
});
const turnSchema = z
  .strictObject({
    scenarioId: conversationScopeSchema,
    intent: intentIdSchema.optional(),
    context: syntheticContextSchema.optional(),
    utterance: z
      .string()
      .trim()
      .min(1)
      .max(800)
      .transform((value) =>
        Array.from(value)
          .filter((character) => {
            const code = character.charCodeAt(0);
            return code >= 32 || code === 9 || code === 10 || code === 13;
          })
          .join(""),
      )
      .optional(),
    history: z.array(historyEntrySchema).max(6).optional(),
    opening: z.literal(true).optional(),
  })
  .refine(
    (turn) => Boolean(turn.intent ?? turn.utterance ?? turn.opening),
    "turn_required",
  );
const emptyObject = z.strictObject({});

async function catalogue(db: D1Database) {
  const { results } = await db
    .prepare("SELECT payload FROM catalogue ORDER BY id")
    .all<{ payload: string }>();
  return results.map(({ payload }) => JSON.parse(payload) as Activity);
}

async function supportResources(db: D1Database) {
  const { results } = await db
    .prepare("SELECT payload FROM support_resources ORDER BY id")
    .all<{ payload: string }>();
  const resources = results.map(
    ({ payload }) => JSON.parse(payload) as SupportResource,
  );
  const order = { emergency: 0, trusted: 1, helpline: 2, campus: 3 };
  return resources.sort(
    (first, second) => order[first.kind] - order[second.kind],
  );
}

async function checkIn(request: Request, env: Env) {
  const turn = await readJson(request, turnSchema);
  const session = await requireSession(request, env.DB);
  if (session.scenario_id !== turn.scenarioId)
    throw new HttpError(409, "scenario_mismatch");
  if (session.safety_active) return json(safetyReply(turn.context?.language));
  if (
    (turn.intent && intentNeedsSupport(turn.intent)) ||
    (turn.utterance && safetyIntent(turn.utterance))
  ) {
    await activateSafety(env.DB, session);
    return json(safetyReply(turn.context?.language));
  }
  if (!(await reserveTurn(env.DB, session.id, session.browser_id))) {
    throw new HttpError(429, "slow_down", { "Retry-After": "60" });
  }
  const turnResult = await converse(env, env.DB, turn, {
    sessionId: session.id,
    browserId: session.browser_id,
    tier: session.tier,
  });
  // An overlapping support request can activate safeguarding during provider inference.
  if ((await requireSession(request, env.DB)).safety_active) {
    return json(safetyReply(turn.context?.language));
  }
  return json(turnResult);
}

const TRANSCRIBE_MODELS = [
  "@cf/openai/whisper-large-v3-turbo",
  "@cf/openai/whisper",
] as const;
const MAX_AUDIO_BYTES = 2_000_000;

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

async function transcribe(request: Request, env: Env) {
  const session = await requireSession(request, env.DB);
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "invalid_request");
  const parts: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes += chunk.value.length;
    if (bytes > MAX_AUDIO_BYTES) {
      void reader.cancel().catch(() => undefined);
      throw new HttpError(413, "audio_too_large");
    }
    parts.push(chunk.value);
  }
  if (!bytes) throw new HttpError(400, "invalid_request");
  const audio = new Uint8Array(bytes);
  let offset = 0;
  for (const part of parts) {
    audio.set(part, offset);
    offset += part.length;
  }
  if (!env.AI) throw new HttpError(503, "transcription_unavailable");
  if (!(await reserveTranscribe(env.DB, session.id, session.browser_id)))
    throw new HttpError(429, "slow_down", { "Retry-After": "60" });
  const encoded = toBase64(audio);
  for (const model of TRANSCRIBE_MODELS) {
    try {
      const result = await env.AI.run(model, { audio: encoded });
      const parsed = z.object({ text: z.string().max(4000) }).safeParse(result);
      if (parsed.success)
        return json({ text: parsed.data.text.trim().slice(0, 800) });
    } catch {
      // Try the next transcription model before reporting unavailability.
    }
  }
  throw new HttpError(503, "transcription_unavailable");
}

export async function handleApi(
  request: Request,
  env: Env,
  waitUntil: (promise: Promise<unknown>) => void,
) {
  try {
    checkOrigin(request);
    const path = new URL(request.url).pathname;
    switch (`${request.method} ${path}`) {
      case "GET /api/health": {
        const seeded = await env.DB.prepare(
          "SELECT 1 AS ready FROM catalogue LIMIT 1",
        ).first("ready");
        return seeded
          ? json({ status: "ok" })
          : json({ status: "unavailable" }, 503);
      }
      case "GET /api/config":
        return json({
          turnstileSiteKey: getTurnstileSiteKey(env),
          presenterEnabled: Boolean(env.PRESENTER_ACCESS_CODE),
        });
      case "GET /api/catalogue":
        return json({ catalogue: await catalogue(env.DB) });
      case "GET /api/support-resources":
        return json({ resources: await supportResources(env.DB) });
      case "POST /api/session": {
        const input = await readJson(request, sessionRequestSchema);
        const session = await createSession(request, env.DB, env, input);
        waitUntil(cleanupExpired(env.DB).catch(() => undefined));
        return json(session.payload, 201, { "Set-Cookie": session.cookie });
      }
      case "POST /api/check-in":
        return await checkIn(request, env);
      case "POST /api/transcribe":
        return await transcribe(request, env);
      case "POST /api/session/reset": {
        await readJson(request, emptyObject);
        await resetSession(env.DB, await requireSession(request, env.DB));
        return json({ reset: true });
      }
      default:
        return json({ error: "not_found" }, 404);
    }
  } catch (error) {
    if (error instanceof HttpError)
      return json({ error: error.code }, error.status, error.headers);
    return json({ error: "service_unavailable" }, 503);
  }
}
