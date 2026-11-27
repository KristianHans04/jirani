import { intents, mapUtterance, safetyIntent, type IntentId } from "./intents";
import { interestIds, type GroupSize, type InterestId } from "./types";

export const conversationId = "conversation" as const;
export const introduction = "Hey, I’m Jirani. How’s your day going?";

export type MessageMeaning = {
  intent?: IntentId;
  interests: InterestId[];
  groupSize?: GroupSize;
  freeOnly?: boolean;
  time?: string;
  request?: "schedule" | "recommend" | "plan" | "unknown";
  summary: string;
};

function readTime(text: string) {
  const match = text.match(
    /\b(at |around )?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/i,
  );
  if (!match || (!match[1] && !match[3] && !match[4])) return;
  const hour = Number(match[2]);
  const minute = Number(match[3] ?? "0");
  const meridiem = match[4]?.toLowerCase()[0];
  if (minute > 59 || hour > 23 || (meridiem && (hour < 1 || hour > 12))) return;
  const localHour = meridiem ? (hour % 12) + (meridiem === "p" ? 12 : 0) : hour;
  return [localHour, minute]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export function checkInTime(phrase: string, pending: boolean) {
  const text = phrase.toLowerCase().trim();
  const scheduling = /\b(?:check[ -]?in|call|ring|remind)\b/.test(text);
  const timeOnly =
    /^(?:(?:at|around)\s+)?\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?$/.test(text);
  return scheduling || (pending && timeOnly) ? readTime(text) : undefined;
}

export function interpretMessage(
  phrase: string,
  pending = false,
): MessageMeaning {
  const text = phrase.toLowerCase().replace(/[’]/g, "'");
  const safety = safetyIntent(phrase);
  if (safety)
    return { intent: safety, interests: [], summary: "I need human support." };
  const time = checkInTime(phrase, pending);
  if (time)
    return { interests: [], time, summary: `Please check in at ${time}.` };
  if (
    /\b(?:schedule|what time|daily check[ -]?in|set (?:a|my) check[ -]?in)\b/.test(
      text,
    )
  )
    return {
      interests: [],
      request: "schedule",
      summary: "Can we set a time to check in?",
    };

  // Capture only catalogue vocabulary and known preference flags. The typed string never crosses this boundary.
  const interested =
    /\b(?:I (?:like|love|enjoy|prefer|miss|want|practice|play|do|am into|used to|would like)|interested in|into|passion for|my hobby)\b/i.test(
      text,
    );
  const interests = interested
    ? interestIds
        .filter((interest) => new RegExp(`\\b${interest}\\b`).test(text))
        .slice(0, 4)
    : [];
  if (
    interested &&
    /\b(?:take photos|taking photos|photo walks?)\b/.test(text) &&
    !interests.includes("photography")
  )
    interests.push("photography");
  const groupSize =
    /\b(?:small(?:er)? (?:group|gathering)|a few people|avoid crowds)\b/.test(
      text,
    )
      ? "small"
      : /\b(?:on my own|solo|by myself)\b/.test(text) &&
          /\b(?:prefer|rather|activities)\b/.test(text)
        ? "solo"
        : undefined;
  const freeOnly =
    /\b(?:free (?:activities|options|ideas|events|groups)|something free|no[- ]cost|costs? nothing|prefer (?:something )?free|budget is tight)\b/.test(
      text,
    );
  const plan =
    /\b(?:weekly plan|plan for (?:this|the) week|what can i do this week)\b/.test(
      text,
    );
  const recommend =
    /\b(?:recommend\w*|suggest\w*|find (?:me )?(?:a |some )?(?:groups?|communit(?:y|ies)|events?|activities|something)|(?:any|other) (?:ideas|groups|activities|recommendations)|another option)\b/.test(
      text,
    );
  const exact = mapUtterance(phrase);
  const ordinary =
    exact ??
    (/\b(?:friends?.{0,26}graduated|miss (?:my friends|having people|company)|lonely|isolated)\b/.test(
      text,
    )
      ? "lonely"
      : /\b(?:school|coursework|deadline|exams?|work|job|tired|exhausted|stressed|overwhelmed)\b/.test(
            text,
          )
        ? "pressure"
        : /\b(?:finished|passed|completed|proud)\b/.test(text)
          ? "achievement"
          : /\b(?:pretty good|going well|i(?:'m| am) (?:good|okay|fine|well|great)|good day|today was (?:fine|okay|good)|doing (?:good|well|okay|fine))\b/.test(
                text,
              )
            ? "good"
            : /\b(?:remember|what have i told you)\b/.test(text)
              ? "memory"
              : /^(?:hey|hello|hi|sasa|niaje|habari|mambo|good (?:morning|afternoon|evening)|how are you|how's it going)(?: jirani)?[!?,. ]*$/.test(
                    text,
                  )
                ? "greeting"
                : undefined);
  const intent =
    ordinary ??
    (interests.includes("photography")
      ? "photo"
      : groupSize === "small"
        ? "small_group"
        : freeOnly
          ? "free_only"
          : undefined);
  const facts = [
    interests.length ? `I’m interested in ${interests.join(", ")}.` : "",
    groupSize === "small"
      ? "I prefer small groups."
      : groupSize === "solo"
        ? "I prefer activities I can do alone."
        : "",
    freeOnly ? "I’d prefer something free." : "",
    plan
      ? "Could you suggest a plan for this week?"
      : recommend
        ? "What would you recommend?"
        : "",
  ].filter(Boolean);
  return {
    intent,
    interests,
    groupSize,
    freeOnly,
    request: plan
      ? "plan"
      : recommend || intent === "alternatives"
        ? "recommend"
        : !intent && !facts.length
          ? "unknown"
          : undefined,
    summary:
      facts.join(" ") ||
      (intent ? summarizeIntent(intent) : "Message omitted from saved history"),
  };
}

const summaries: Partial<Record<IntentId, string>> = {
  good: "My day’s going okay.",
  lonely: "I’ve been missing having people around.",
  pressure: "I’m feeling some pressure from school.",
  achievement: "I finished something I’m proud of.",
  photo: "I’d like to spend more time on photography.",
  memory: "What do you remember?",
  greeting: "Hey, Jirani.",
};

export function summarizeIntent(intent: IntentId) {
  return summaries[intent] ?? intents[intent].label;
}
