import { useEffect, useRef, useState } from "react";
import { catalogue } from "./domain/catalogue";
import { recommendInChat, type ChatLink } from "./domain/chat-recommendations";
import {
  conversationId,
  introduction,
  interpretMessage,
} from "./domain/conversation";
import {
  fallbackReply,
  guidedReply,
  safetyReply,
  type CheckInResult,
  type ReplySource,
} from "./domain/guided";
import {
  applyIntent,
  applySuggestion,
  toSyntheticContext,
  type Profile,
} from "./domain/profile";
import type { Activity } from "./domain/types";
import type { VoiceCallResult } from "./voice/VoiceCall";

type TextMessage = {
  id: string;
  time: string;
  kind: "text";
  from: "user" | "jirani";
  text: string;
  source?: ReplySource;
  link?: ChatLink;
};
type CallMessage = {
  id: string;
  time: string;
  kind: "call";
  call: VoiceCallResult;
};
export type ChatMessage = TextMessage | CallMessage;

const SESSION_MS = 2 * 60 * 60 * 1000;
const storageSlot = "jirani.conversation.v1";
const emptyProfile: Profile = {
  interests: [],
  groupSize: "flexible",
  communication: "Either",
  moods: [],
  goal: "",
  themes: [],
  suggestedThemes: [],
  dismissedThemes: [],
  saved: [],
  declined: [],
  planned: [],
  completed: [],
  freeOnly: false,
  busy: false,
  safetyActive: false,
  recentIntents: [],
  custom: true,
};
type LocalSession = {
  expires: number;
  profile: Profile;
  messages: ChatMessage[];
  checkInTime?: string;
  awaitingTime?: boolean;
  seen: string[];
  csrf?: string;
};
type RemoteSession = {
  csrf: string;
  challengeRequired: boolean;
  presenter?: boolean;
};

function message(
  from: TextMessage["from"],
  text: string,
  extras?: { source?: ReplySource; link?: ChatLink },
): TextMessage {
  return {
    id: crypto.randomUUID(),
    time: new Date().toISOString(),
    kind: "text",
    from,
    text,
    ...extras,
  };
}

function newSession(checkInTime?: string): LocalSession {
  return {
    expires: Date.now() + SESSION_MS,
    profile: emptyProfile,
    messages: [message("jirani", introduction)],
    seen: [],
    checkInTime,
  };
}

function restoreSession() {
  try {
    const stored = JSON.parse(
      sessionStorage.getItem(storageSlot) ?? "null",
    ) as LocalSession | null;
    if (stored && stored.expires > Date.now() && stored.messages.length)
      return stored;
    if (
      stored?.checkInTime &&
      /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(stored.checkInTime)
    )
      return newSession(stored.checkInTime);
  } catch {
    /* A browser without storage keeps the conversation until refresh. */
  }
  return newSession();
}

async function api<T>(
  path: string,
  body?: object,
  csrf?: string,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/" + path, {
    credentials: "same-origin",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(14_000)])
      : AbortSignal.timeout(14_000),
    ...(body && {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(csrf && { "X-Jirani-CSRF": csrf }),
      },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json() as Promise<T>;
}

function recentHistory(messages: ChatMessage[]) {
  return messages
    .filter((item): item is TextMessage => item.kind === "text")
    .slice(-6)
    .map((item) => ({ from: item.from, text: item.text.slice(0, 400) }));
}

export function useDemo() {
  const [data, setData] = useState(restoreSession);
  const [busy, setBusy] = useState(false);
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [entries, setEntries] = useState(catalogue);
  const pending = useRef<AbortController | null>(null);
  const generation = useRef(0);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageSlot, JSON.stringify(data));
    } catch {
      /* Storage may be disabled. */
    }
    const expiry = window.setTimeout(
      () => {
        generation.current++;
        pending.current?.abort();
        pending.current = null;
        setBusy(false);
        setData((prior) => newSession(prior.checkInTime));
      },
      Math.max(0, data.expires - Date.now()),
    );
    return () => window.clearTimeout(expiry);
  }, [data]);

  useEffect(() => {
    const controller = new AbortController();
    void api<{ turnstileSiteKey: string | null }>(
      "config",
      undefined,
      undefined,
      controller.signal,
    )
      .then((result) => setSiteKey(result.turnstileSiteKey))
      .catch(() => {});
    void api<{ catalogue: Activity[] }>(
      "catalogue",
      undefined,
      undefined,
      controller.signal,
    )
      .then((result) => {
        if (result.catalogue.length) setEntries(result.catalogue);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  async function reset() {
    generation.current++;
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setData(newSession());
    if (data.csrf) await api("session/reset", {}, data.csrf).catch(() => {});
  }

  async function verify(
    proof: { challengeToken: string } | { presenterCode: string },
  ) {
    const current = generation.current;
    try {
      const result = await api<RemoteSession>(
        "session",
        { scenarioId: conversationId, ...proof },
        data.csrf,
      );
      if (current !== generation.current) return false;
      setData((prior) => ({ ...prior, csrf: result.csrf }));
      return "presenterCode" in proof
        ? !!result.presenter
        : !result.challengeRequired;
    } catch {
      return false;
    }
  }

  function recordCall(call: VoiceCallResult) {
    setData((prior) => ({
      ...prior,
      messages: [
        ...prior.messages,
        { id: crypto.randomUUID(), time: call.time, kind: "call", call },
      ].slice(-100) as ChatMessage[],
    }));
  }

  async function ensureSession() {
    const existing = data.csrf;
    if (existing) return existing;
    const result = await api<RemoteSession>("session", {
      scenarioId: conversationId,
    });
    setData((prior) => ({ ...prior, csrf: result.csrf }));
    return result.csrf;
  }

  async function transcribe(audio: Blob) {
    const csrf = await ensureSession();
    const response = await fetch("/api/transcribe", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": audio.type || "audio/webm",
        "X-Jirani-CSRF": csrf,
      },
      body: audio,
      signal: AbortSignal.timeout(14_000),
    });
    if (!response.ok) throw new Error(String(response.status));
    return ((await response.json()) as { text: string }).text;
  }

  async function sendVoice(audio: Blob) {
    const text = await transcribe(audio);
    if (!text.trim()) return;
    return send(text);
  }

  async function openCall(): Promise<CheckInResult | undefined> {
    if (pending.current || data.profile.safetyActive) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    let result: CheckInResult = guidedReply(
      conversationId,
      "greeting",
      toSyntheticContext(data.profile, "en-KE"),
    );
    let csrf = data.csrf;
    try {
      const session = csrf ?? (await ensureSession());
      csrf = session;
      result = await api<CheckInResult>(
        "check-in",
        {
          scenarioId: conversationId,
          intent: "greeting",
          opening: true,
          context: toSyntheticContext(data.profile, "en-KE"),
          history: recentHistory(data.messages),
        },
        session,
        controller.signal,
      );
    } catch {
      /* The scripted greeting keeps the call usable without inference. */
    }
    if (controller.signal.aborted || pending.current !== controller) return;
    pending.current = null;
    setBusy(false);
    setData((prior) => ({
      ...prior,
      csrf,
      messages: [
        ...prior.messages,
        message("jirani", result.reply, { source: result.source }),
      ].slice(-100),
    }));
    return result;
  }

  async function send(raw: string): Promise<CheckInResult | undefined> {
    const value = raw.trim().slice(0, 800);
    if (!value || pending.current || data.profile.safetyActive) return;
    const interpreted = interpretMessage(value, data.awaitingTime);
    const sent = message("user", value);
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setData((prior) => ({
      ...prior,
      messages: [...prior.messages, sent].slice(-100),
    }));

    const updated = interpreted.intent
      ? applyIntent(data.profile, interpreted.intent)
      : data.profile;
    const profile = {
      ...updated,
      interests: [
        ...new Set([...interpreted.interests, ...updated.interests]),
      ].slice(0, 6),
      groupSize: interpreted.groupSize ?? updated.groupSize,
      freeOnly: interpreted.freeOnly || updated.freeOnly,
    };
    let result: CheckInResult;
    let link: ChatLink | undefined;
    let suggestedId: string | undefined;
    let csrf = data.csrf;
    if (interpreted.time) {
      result = {
        source: "guided",
        safety: false,
        reply: `I’ll check in at ${interpreted.time} East Africa Time while this tab is open.`,
      };
    } else if (interpreted.request === "schedule") {
      result = {
        source: "guided",
        safety: false,
        reply:
          "What time would work for a daily check-in? I use East Africa Time.",
      };
    } else if (
      interpreted.request === "recommend" ||
      interpreted.request === "plan"
    ) {
      const recommendation = recommendInChat(
        profile,
        entries,
        interpreted.request === "plan",
        data.seen,
      );
      result = {
        source: "guided",
        safety: false,
        reply: recommendation.text,
      };
      link = recommendation.link;
      suggestedId = recommendation.id;
    } else if (
      interpreted.intent === "support" ||
      interpreted.intent === "unsafe"
    ) {
      // Show human support without waiting for the network. The server
      // independently records the safeguarding state for this session.
      result = safetyReply("en-KE");
      const current = generation.current;
      void (async () => {
        try {
          const session = csrf ?? (await ensureSession());
          await api(
            "check-in",
            {
              scenarioId: conversationId,
              ...(interpreted.intent ? { intent: interpreted.intent } : {}),
              utterance: value,
            },
            session,
          );
          if (current === generation.current)
            setData((prior) => ({ ...prior, csrf: session }));
        } catch {
          /* Support is shown even when the network is unavailable. */
        }
      })();
    } else {
      const context = toSyntheticContext(
        interpreted.intent === "memory" ? data.profile : profile,
        "en-KE",
      );
      result = interpreted.intent
        ? guidedReply(conversationId, interpreted.intent, context)
        : fallbackReply(context.language);
      try {
        const session = csrf ?? (await ensureSession());
        csrf = session;
        result = await api<CheckInResult>(
          "check-in",
          {
            scenarioId: conversationId,
            ...(interpreted.intent ? { intent: interpreted.intent } : {}),
            context,
            utterance: value,
            history: recentHistory(data.messages),
          },
          session,
          controller.signal,
        );
      } catch (error) {
        if (error instanceof Error && ["401", "409"].includes(error.message))
          csrf = undefined;
      }
    }
    if (controller.signal.aborted || pending.current !== controller) return;
    pending.current = null;
    setBusy(false);
    const reply = message("jirani", result.reply, {
      source: result.source,
      link,
    });
    setData((prior) => ({
      ...prior,
      csrf,
      checkInTime: interpreted.time ?? prior.checkInTime,
      awaitingTime:
        interpreted.request === "schedule" ||
        (!interpreted.time && prior.awaitingTime),
      seen: suggestedId
        ? [...new Set([...prior.seen, suggestedId])].slice(-30)
        : prior.seen,
      profile: result.safety
        ? { ...profile, safetyActive: true }
        : applySuggestion(profile, result.update?.suggestedTheme),
      messages: [...prior.messages, reply].slice(-100),
    }));
    return result;
  }

  return {
    data,
    busy,
    siteKey,
    send,
    sendVoice,
    openCall,
    recordCall,
    reset,
    verify,
  };
}
