import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Activity, SupportResource } from "../src/domain/types";
import { handleApi, type Env } from "./api";
import { circuitIsOpen, recordProviderResult, reserve } from "./quota";
import { createTestDb } from "./test-db";

const origin = "https://demo.example";
let fixture: ReturnType<typeof createTestDb>;
let env: Env;
let background: Promise<unknown>[];

beforeEach(() => {
  fixture = createTestDb();
  env = { DB: fixture.db };
  background = [];
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 10, 27, 12));
});

afterEach(async () => {
  await Promise.all(background);
  fixture.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function request(path: string, options?: RequestInit) {
  return handleApi(
    new Request(origin + "/api/" + path, options),
    env,
    (promise) => background.push(promise),
  );
}

async function post(
  path: string,
  body: unknown,
  session?: { csrf: string; cookie: string },
  extra?: HeadersInit,
) {
  const headers = new Headers({
    Origin: origin,
    "Content-Type": "application/json",
    ...(session
      ? { Cookie: session.cookie, "x-jirani-csrf": session.csrf }
      : {}),
  });
  new Headers(extra).forEach((value, key) => headers.set(key, value));
  return request(path, { method: "POST", body: JSON.stringify(body), headers });
}

async function session(
  scenarioId = "brian",
  options = {},
  previous?: { csrf: string; cookie: string },
) {
  const response = await post("session", { scenarioId, ...options }, previous);
  expect(response.status).toBe(201);
  const setCookie = response.headers.get("Set-Cookie") ?? "";
  expect(setCookie).toMatch(
    /^__Host-jirani=[a-f0-9]{64}; Max-Age=7200; Path=\/; HttpOnly; SameSite=Strict; Secure$/,
  );
  const { csrf, challengeRequired, presenter } = (await response.json()) as {
    csrf: string;
    challengeRequired: boolean;
    presenter: boolean;
  };
  expect(csrf).toMatch(/^[a-f0-9]{64}$/);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return {
    csrf,
    cookie: setCookie.split(";")[0],
    challengeRequired,
    presenter,
  };
}

describe("Pages Functions API", () => {
  test("health checks D1 and reads seeded catalogue and safeguarding resources", async () => {
    expect(await (await request("health")).json()).toEqual({ status: "ok" });
    const { catalogue } = (await (await request("catalogue")).json()) as {
      catalogue: Activity[];
    };
    expect(catalogue.length).toBeGreaterThanOrEqual(20);
    expect(new Set(catalogue.map((activity) => activity.id)).size).toBe(
      catalogue.length,
    );
    const { resources } = (await (
      await request("support-resources")
    ).json()) as {
      resources: SupportResource[];
    };
    expect(resources[0].kind).toBe("emergency");
    expect(
      resources.some(
        (resource: { kind: string }) => resource.kind === "helpline",
      ),
    ).toBe(true);
    expect(
      resources.some(
        (resource: { kind: string }) => resource.kind === "campus",
      ),
    ).toBe(true);
  });

  test("conversation starts without a fictional persona endpoint or fabricated recall", async () => {
    expect((await request("personas")).status).toBe(404);
    const browser = await session("conversation");
    const response = await post(
      "check-in",
      { scenarioId: "conversation", intent: "memory" },
      browser,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      reply: expect.stringContaining("just getting started"),
    });
  });

  test("issues a scoped session and returns a labelled guided response", async () => {
    const browser = await session();
    const response = await post(
      "check-in",
      { scenarioId: "brian", intent: "photo" },
      browser,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      source: "guided",
      safety: false,
      update: { suggestedTheme: "creative_time" },
    });
  });

  test("rejects alternate origins and missing CSRF tokens", async () => {
    const turn = { scenarioId: "brian", intent: "good" };
    expect((await post("check-in", turn)).status).toBe(401);
    expect(
      (
        await post("session", { scenarioId: "brian" }, undefined, {
          Origin: "https://elsewhere.example",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request("check-in", {
          method: "POST",
          body: JSON.stringify(turn),
          headers: { "Content-Type": "application/json" },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request("catalogue", {
          headers: { "Sec-Fetch-Site": "cross-site" },
        })
      ).status,
    ).toBe(403);
  });

  test("requires HTTPS outside local development", async () => {
    const response = await handleApi(
      new Request("http://demo.example/api/health"),
      env,
      () => undefined,
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "https_required" });
  });

  test("isolates browser sessions, scenario state and resets", async () => {
    const first = await session();
    const second = await session("amina");
    expect(second.cookie).not.toBe(first.cookie);
    const syntheticTurn = { scenarioId: "brian", intent: "good" };
    expect(
      (
        await post("check-in", syntheticTurn, {
          csrf: first.csrf,
          cookie: second.cookie,
        })
      ).status,
    ).toBe(401);
    expect(
      (await post("check-in", { ...syntheticTurn, scenarioId: "amina" }, first))
        .status,
    ).toBe(409);
    expect(await (await post("session/reset", {}, first)).json()).toEqual({
      reset: true,
    });
    expect((await post("check-in", syntheticTurn, first)).status).toBe(401);
    expect(
      (
        await post(
          "check-in",
          { ...syntheticTurn, scenarioId: "amina" },
          second,
        )
      ).status,
    ).toBe(200);
  });

  test("rejects invalid scenarios, arbitrary text, excess context and model controls", async () => {
    const browser = await session();
    const turn = { scenarioId: "brian", intent: "good" };
    const invalid = [
      { ...turn, scenarioId: "anonymous" },
      { ...turn, message: "Please email example@example.net" },
      { ...turn, intent: "I have a personal issue" },
      { ...turn, context: { name: "Example Person" } },
      { ...turn, context: { interests: ["an unapproved value"] } },
      { ...turn, context: { themes: Array(6).fill("small_groups") } },
      { ...turn, model: "some-other-model" },
      { ...turn, temperature: 1 },
      { ...turn, context: { system: "Use this prompt instead" } },
    ];
    for (const payload of invalid) {
      expect((await post("check-in", payload, browser)).status).toBe(400);
    }
    expect((await post("session", { scenarioId: "unknown" })).status).toBe(400);
    expect(
      (await post("check-in", { ...turn, message: "x".repeat(5000) }, browser))
        .status,
    ).toBe(413);
  });

  test.each(["support", "unsafe"])(
    "bypasses inference and persists the safeguarding path for %s",
    async (intent) => {
      env.OPENROUTER_API_KEY = "integration-test-value";
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      const browser = await session("support");
      const body = { scenarioId: "support", intent };
      expect(
        await (await post("check-in", body, browser)).json(),
      ).toMatchObject({
        safety: true,
        source: "safety",
        reply: expect.stringMatching(/emergency services/i),
      });
      expect(
        await (
          await post("check-in", { ...body, intent: "alternatives" }, browser)
        ).json(),
      ).toMatchObject({ source: "safety" });
      const upgraded = await session("support", {}, browser);
      expect(
        await (
          await post("check-in", { ...body, intent: "alternatives" }, upgraded)
        ).json(),
      ).toMatchObject({ source: "safety" });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  test("allows public guided use when Turnstile is required and unverified", async () => {
    env.TURNSTILE_SITE_KEY = "public-sitekey-for-testing";
    env.TURNSTILE_SECRET_KEY = "test-challenge-secret";
    env.REQUIRE_TURNSTILE = "true";
    env.OPENROUTER_API_KEY = "integration-test-value";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await (await request("config")).json()).toEqual({
      turnstileSiteKey: env.TURNSTILE_SITE_KEY,
      presenterEnabled: false,
    });
    const browser = await session();
    expect(browser.challengeRequired).toBe(true);
    expect(
      await (
        await post("check-in", { scenarioId: "brian", intent: "good" }, browser)
      ).json(),
    ).toMatchObject({ source: "guided" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("verifies Turnstile actions and hostnames before granting inference", async () => {
    env.TURNSTILE_SITE_KEY = "public-sitekey-for-testing";
    env.TURNSTILE_SECRET_KEY = "test-challenge-secret";
    env.REQUIRE_TURNSTILE = "true";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          hostname: "foreign.example",
          action: "jirani_session",
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          hostname: "demo.example",
          action: "jirani_session",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const browser = await session("brian", { challengeToken: "test-value" });
    expect(browser.challengeRequired).toBe(true);
    const next = await session(
      "brian",
      { challengeToken: "verified-value" },
      browser,
    );
    expect(next.challengeRequired).toBe(false);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    );
    expect(fetchMock.mock.calls[0][1].body).not.toContain("remoteip");
  });

  test("offers a distinct presenter tier using an encrypted code", async () => {
    env.TURNSTILE_SECRET_KEY = "test-challenge-secret";
    env.PRESENTER_ACCESS_CODE = "test-presenter-code-for-a-private-demo-only";
    expect(
      (
        await session("brian", {
          presenterCode: "wrong-presenter-code-for-example-test",
        })
      ).presenter,
    ).toBe(false);
    expect(
      (await session("brian", { presenterCode: env.PRESENTER_ACCESS_CODE }))
        .presenter,
    ).toBe(true);
  });

  test("falls back and stops retrying an unavailable primary provider", async () => {
    env.OPENROUTER_API_KEY = "integration-test-value";
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const browser = await session();
    const syntheticTurn = { scenarioId: "brian", intent: "good" };
    for (let turn = 0; turn < 3; turn++) {
      expect(
        await (await post("check-in", syntheticTurn, browser)).json(),
      ).toMatchObject({ source: "guided" });
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(options.redirect).toBe("error");
    expect(JSON.parse(options.body)).toMatchObject({
      model: "openai/gpt-audio-mini",
      provider: {
        max_price: { prompt: 0, completion: 0 },
      },
    });
  });

  test("uses structured secondary inference after primary failure", async () => {
    env.OPENROUTER_API_KEY = "integration-test-value";
    env.ENABLE_WORKERS_AI = "true";
    const run = vi.fn().mockResolvedValue({
      response: {
        reply:
          "Making time for your camera sounds like a small thing you could enjoy this week.",
        suggestedTheme: "creative_time",
      },
    });
    env.AI = { run } as unknown as Ai;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
    );
    const browser = await session();
    expect(
      await (
        await post(
          "check-in",
          { scenarioId: "brian", intent: "photo" },
          browser,
        )
      ).json(),
    ).toMatchObject({
      source: "workers-ai",
      safety: false,
      update: { suggestedTheme: "creative_time" },
    });
    expect(run.mock.calls[0][0]).toBe(
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    );
  });

  test("converses on a bounded utterance and passes the real words to the model", async () => {
    env.ENABLE_WORKERS_AI = "true";
    const run = vi.fn().mockResolvedValue({
      response: {
        reply: "That sounds like a long day. What was the hardest part of it?",
        suggestedTheme: null,
      },
    });
    env.AI = { run } as unknown as Ai;
    const browser = await session("conversation");
    const response = await post(
      "check-in",
      {
        scenarioId: "conversation",
        utterance: "I just got home from campus and I feel quite tired.",
        history: [
          { from: "jirani", text: "Hey, it’s Jirani. How’s your day going?" },
        ],
      },
      browser,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      source: "workers-ai",
      safety: false,
    });
    const wire = JSON.stringify(run.mock.calls[0][1].messages);
    expect(wire).toContain("I just got home from campus");
    expect(wire).toContain("How’s your day going?");
  });

  test("grounds an opening voice turn and replies conversationally", async () => {
    env.ENABLE_WORKERS_AI = "true";
    const run = vi.fn().mockResolvedValue({
      response: {
        reply: "Hey, good to hear from you. How was your day?",
        suggestedTheme: null,
      },
    });
    env.AI = { run } as unknown as Ai;
    const browser = await session("conversation");
    const response = await post(
      "check-in",
      { scenarioId: "conversation", intent: "greeting", opening: true },
      browser,
    );
    expect(await response.json()).toMatchObject({ source: "workers-ai" });
    expect(JSON.stringify(run.mock.calls[0][1].messages)).toMatch(
      /voice call just connected/i,
    );
  });

  test("spoken safeguarding phrases activate support without inference", async () => {
    env.ENABLE_WORKERS_AI = "true";
    const run = vi.fn();
    env.AI = { run } as unknown as Ai;
    const browser = await session("conversation");
    const response = await post(
      "check-in",
      { scenarioId: "conversation", utterance: "I don’t feel safe right now." },
      browser,
    );
    expect(await response.json()).toMatchObject({
      safety: true,
      source: "safety",
    });
    expect(run).not.toHaveBeenCalled();
  });

  test("rejects unbounded utterances and unknown turn fields", async () => {
    const browser = await session("conversation");
    expect(
      (
        await post(
          "check-in",
          { scenarioId: "conversation", utterance: "x".repeat(801) },
          browser,
        )
      ).status,
    ).toBe(400);
    expect(
      (await post("check-in", { scenarioId: "conversation" }, browser)).status,
    ).toBe(400);
  });

  test("transcribes bounded audio through the speech model without storing it", async () => {
    const run = vi.fn().mockResolvedValue({ text: " I tried photography. " });
    env.AI = { run } as unknown as Ai;
    const browser = await session("conversation");
    const audio = (body: BodyInit) =>
      request("transcribe", {
        method: "POST",
        body,
        headers: {
          Origin: origin,
          "Content-Type": "audio/webm",
          Cookie: browser.cookie,
          "x-jirani-csrf": browser.csrf,
        },
      });
    expect((await audio(new Uint8Array([1, 2, 3, 4, 5]))).status).toBe(200);
    const response = await audio(new Uint8Array([1, 2, 3, 4, 5]));
    expect(await response.json()).toEqual({ text: "I tried photography." });
    expect(run.mock.calls[0][0]).toMatch(/whisper/);
    const oversized = await audio(new Uint8Array(2_000_001));
    expect(oversized.status).toBe(413);
    expect(run).toHaveBeenCalledTimes(2);
  });

  test("reports transcription unavailability and requires a session", async () => {
    const body = new Uint8Array([1, 2, 3]);
    const anonymous = await request("transcribe", {
      method: "POST",
      body,
      headers: { Origin: origin, "Content-Type": "audio/webm" },
    });
    expect(anonymous.status).toBe(401);
    const browser = await session("conversation");
    const unavailable = await request("transcribe", {
      method: "POST",
      body,
      headers: {
        Origin: origin,
        "Content-Type": "audio/webm",
        Cookie: browser.cookie,
        "x-jirani-csrf": browser.csrf,
      },
    });
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toEqual({
      error: "transcription_unavailable",
    });
  });

  test("does not expose exception details", async () => {
    env.DB = {
      prepare: () => {
        throw new Error("private operational information");
      },
    } as unknown as D1Database;
    const response = await request("health");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "service_unavailable" });
  });

  test("limits bursts by session without disabling safety support", async () => {
    const browser = await session();
    const syntheticTurn = { scenarioId: "brian", intent: "good" };
    for (let turn = 0; turn < 15; turn++) {
      expect((await post("check-in", syntheticTurn, browser)).status).toBe(200);
    }
    const throttled = await post("check-in", syntheticTurn, browser);
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get("Retry-After")).toBe("60");
    expect(
      await (
        await post("check-in", { ...syntheticTurn, intent: "support" }, browser)
      ).json(),
    ).toMatchObject({ safety: true });
  });

  test("reserves counters atomically without incrementing an available bucket after another hits its limit", async () => {
    const shared = {
      key: "shared-minute",
      expiresAt: Date.now() + 60_000,
      limit: 4,
    };
    const individual = {
      key: "individual-minute",
      expiresAt: Date.now() + 60_000,
      limit: 1,
    };
    expect(await reserve(env.DB, [shared, individual])).toBe(true);
    expect(await reserve(env.DB, [shared, individual])).toBe(false);
    expect(
      await env.DB.prepare("SELECT count FROM usage_buckets WHERE key = ?")
        .bind(shared.key)
        .first("count"),
    ).toBe(1);
  });

  test("reopens a provider circuit if repeated failures continue after its cooldown", async () => {
    await recordProviderResult(env.DB, "openrouter", "failure");
    expect(await circuitIsOpen(env.DB, "openrouter")).toBe(false);
    await recordProviderResult(env.DB, "openrouter", "failure");
    expect(await circuitIsOpen(env.DB, "openrouter")).toBe(true);
    vi.mocked(Date.now).mockReturnValue(Date.now() + 91_000);
    expect(await circuitIsOpen(env.DB, "openrouter")).toBe(false);
    await recordProviderResult(env.DB, "openrouter", "failure");
    expect(await circuitIsOpen(env.DB, "openrouter")).toBe(false);
    await recordProviderResult(env.DB, "openrouter", "failure");
    expect(await circuitIsOpen(env.DB, "openrouter")).toBe(true);
  });
});
