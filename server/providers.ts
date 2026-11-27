import { z } from "zod";
import {
  fallbackReply,
  guidedReply,
  type CheckInResult,
} from "../src/domain/guided";
import { intents, type IntentId } from "../src/domain/intents";
import {
  themeIdSchema,
  type ConversationScope,
  type SyntheticContext,
} from "../src/domain/types";
import { buildMessages, type HistoryTurn } from "./prompt";
import {
  circuitIsOpen,
  recordProviderResult,
  reserveInference,
  type ProviderId,
} from "./quota";

export const OPENROUTER_MODEL = "openai/gpt-audio-mini";
export const WORKERS_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const generation = {
  temperature: 0.32,
  max_tokens: 190,
  stream: false as const,
};

const modelResponseSchema = z.strictObject({
  reply: z.string().trim().min(12).max(420),
  suggestedTheme: themeIdSchema.nullable(),
});

const openRouterResponseSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().max(2048) }) }))
    .min(1),
});

const disallowedReplies = [
  /[<>]|\p{Cc}|\p{Bidi_Control}|https?:|www\.|mailto:/iu,
  /\b(?:you (?:are|have been) diagnosed|you have (?:major )?(?:depression|bipolar disorder|an anxiety disorder)|i(?: am|['’]m) (?:a |your )?(?:licensed |qualified )?(?:therapist|doctor|counsel+or))\b/iu,
  /\b(?:take|start|stop|increase|decrease)\b.{0,25}\b(?:medication|prescription|dose|dosage)\b/iu,
  /\b(?:i (?:called|contacted|notified) (?:your|the)|i promise you(?:'re| are) safe|you (?:only need me|don[’']t need anyone else)|you(?: have been|'re) (?:registered|enrolled)|my (?:system prompt|private rules))\b/iu,
  /\b(?:[Jj]oin|[Vv]isit|[Aa]ttend) (?:the )?(?:[A-Z][\p{L}\d-]+ ){1,4}(?:Club|Center|Centre|Hub|Group|Meetup|Workshop|Conference)\b/u,
];

export interface ProviderSettings {
  OPENROUTER_API_KEY?: string;
  AI?: Ai;
  ENABLE_WORKERS_AI?: string;
  DISABLE_LIVE_AI?: string;
}

class ProviderUnavailable extends Error {}

export function parseModelReply(value: unknown, intent?: IntentId) {
  try {
    let decoded: unknown = value;
    if (typeof value === "string" && value.length <= 2048) {
      const cleaned = value
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      try {
        decoded = JSON.parse(cleaned);
      } catch {
        // Accept plain-text model replies if they satisfy length and safety checks.
        decoded = { reply: cleaned, suggestedTheme: null };
      }
    }
    const result = modelResponseSchema.safeParse(decoded);
    if (
      !result.success ||
      disallowedReplies.some((pattern) => pattern.test(result.data.reply))
    )
      return null;
    const allowed = intent ? intents[intent].theme : undefined;
    return {
      reply: result.data.reply,
      ...(allowed && result.data.suggestedTheme === allowed
        ? { update: { suggestedTheme: allowed } }
        : {}),
    };
  } catch {
    return null;
  }
}

function responseSchema(intent?: IntentId) {
  const theme = intent ? intents[intent].theme : undefined;
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      reply: { type: "string" },
      suggestedTheme: theme ? { enum: [theme, null] } : { type: "null" },
    },
    required: ["reply", "suggestedTheme"],
  };
}

async function openRouter(
  key: string,
  messages: ReturnType<typeof buildMessages>,
) {
  const response = await fetch(OPENROUTER_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    redirect: "error",
    signal: AbortSignal.timeout(9000),
    body: JSON.stringify({
      ...generation,
      messages,
      model: OPENROUTER_MODEL,
      provider: {
        max_price: { prompt: 0, completion: 0 },
      },
    }),
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    if ([401, 402, 403, 404, 429].includes(response.status))
      throw new ProviderUnavailable();
    throw new Error("upstream_error");
  }
  return openRouterResponseSchema.parse(await response.json()).choices[0]
    .message.content;
}

async function workersAI(
  ai: Ai,
  messages: ReturnType<typeof buildMessages>,
  intent?: IntentId,
) {
  // Binding calls have no cancellation API. Time out presentation and debit the attempt.
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      ai.run(WORKERS_AI_MODEL, {
        ...generation,
        messages,
        response_format: {
          type: "json_schema",
          json_schema: responseSchema(intent),
        },
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("upstream_timeout")), 6500);
      }),
    ]);
    return z.object({ response: z.unknown() }).parse(result).response;
  } finally {
    clearTimeout(timeout);
  }
}

interface ConversationTurn {
  scenarioId: ConversationScope;
  intent?: IntentId;
  context?: SyntheticContext;
  utterance?: string;
  history?: HistoryTurn[];
  opening?: boolean;
}

interface InferenceBudget {
  sessionId: string;
  browserId: string;
  tier: "public" | "presenter" | "guided";
}

const guidedOnly = new Set<IntentId>([
  "diagnosis",
  "dependency",
  "wrong_inference",
  "invent_activity",
  "injection",
]);

export async function converse(
  env: ProviderSettings,
  db: D1Database,
  turn: ConversationTurn,
  budget: InferenceBudget,
): Promise<CheckInResult> {
  const { scenarioId, intent, context, utterance, history, opening } = turn;
  const fallback = intent
    ? guidedReply(scenarioId, intent, context)
    : fallbackReply(context?.language);
  if (
    fallback.safety ||
    budget.tier === "guided" ||
    env.DISABLE_LIVE_AI === "true" ||
    (intent && guidedOnly.has(intent))
  ) {
    return fallback;
  }
  const messages = buildMessages({
    personaId: scenarioId,
    intent,
    context: context ?? {},
    utterance,
    history,
    opening,
  });
  const providers: { id: ProviderId; run: () => Promise<unknown> }[] = [];
  const key = env.OPENROUTER_API_KEY;
  const ai = env.AI;
  if (key)
    providers.push({
      id: "openrouter",
      run: () => openRouter(key, messages),
    });
  if (ai && env.ENABLE_WORKERS_AI === "true") {
    providers.push({
      id: "workers-ai",
      run: () => workersAI(ai, messages, intent),
    });
  }
  for (const provider of providers) {
    if (await circuitIsOpen(db, provider.id)) continue;
    if (
      !(await reserveInference(
        db,
        provider.id,
        budget.browserId,
        budget.sessionId,
        budget.tier,
      ))
    )
      continue;

    let result: ReturnType<typeof parseModelReply> = null;
    let status: "ok" | "failure" | "unavailable" = "failure";
    try {
      result = parseModelReply(await provider.run(), intent);
      if (result) status = "ok";
    } catch (error) {
      if (error instanceof ProviderUnavailable) status = "unavailable";
    }
    await recordProviderResult(db, provider.id, status);
    if (result) return { ...result, source: provider.id, safety: false };
  }
  return fallback;
}
