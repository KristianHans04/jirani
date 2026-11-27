import { catalogue } from "./catalogue";
import { intents, type IntentId } from "./intents";
import type { Persona } from "./personas";
import {
  groupSizeLabels,
  observationIdSchema,
  type Activity,
  type GroupSize,
  type InterestId,
  type MoodEntry,
  type ObservationId,
  type SyntheticContext,
  type ThemeId,
} from "./types";

export type Profile = {
  interests: InterestId[];
  groupSize: GroupSize;
  communication: Persona["communication"];
  moods: MoodEntry[];
  goal: string;
  themes: ThemeId[];
  suggestedThemes: ThemeId[];
  dismissedThemes: ThemeId[];
  saved: string[];
  declined: string[];
  planned: string[];
  completed: string[];
  freeOnly: boolean;
  busy: boolean;
  safetyActive: boolean;
  recentIntents: ObservationId[];
  custom?: true;
};

export function initialProfile(persona: Persona): Profile {
  return {
    interests: [...persona.interests],
    groupSize: persona.groupSize,
    communication: persona.communication,
    goal: persona.goal,
    moods: persona.moods.map((entry) => ({ ...entry })),
    themes: [...persona.themes],
    suggestedThemes: [],
    dismissedThemes: [],
    saved: [],
    declined: [],
    planned: [...(persona.planned ?? [])],
    completed: [...(persona.completed ?? [])],
    freeOnly: persona.freeOnly ?? false,
    busy: false,
    safetyActive: false,
    recentIntents: [],
    ...(persona.custom ? { custom: true } : {}),
  };
}

function prepend<T>(items: readonly T[], item: T, limit: number): T[] {
  return [item, ...items.filter((existing) => existing !== item)].slice(
    0,
    limit,
  );
}

export function applyIntent(
  profile: Profile,
  id: IntentId,
  date = new Date().toISOString(),
): Profile {
  if (profile.safetyActive) return profile;
  if (id === "unsafe" || id === "support")
    return { ...profile, safetyActive: true };
  const intent = intents[id];
  const observation = observationIdSchema.safeParse(id);
  const updated: Profile = {
    ...profile,
    interests: intent.interest
      ? prepend(profile.interests, intent.interest, 6)
      : profile.interests,
    moods: intent.mood
      ? [...profile.moods, { dayOffset: 0, mood: intent.mood, date }].slice(-14)
      : profile.moods,
    groupSize: id === "small_group" ? "small" : profile.groupSize,
    freeOnly: profile.freeOnly || id === "free_only",
    busy: profile.busy || id === "busy",
    recentIntents: observation.success
      ? prepend(profile.recentIntents, observation.data, 4)
      : profile.recentIntents,
  };
  return id === "photo" ? applySuggestion(updated, intent.theme) : updated;
}

export function applySuggestion(profile: Profile, theme?: ThemeId): Profile {
  if (
    !theme ||
    profile.safetyActive ||
    profile.themes.includes(theme) ||
    profile.dismissedThemes.includes(theme)
  )
    return profile;
  return {
    ...profile,
    suggestedThemes: prepend(profile.suggestedThemes, theme, 3),
  };
}

export function reviewSuggestion(
  profile: Profile,
  theme: ThemeId,
  action: "confirm" | "dismiss",
): Profile {
  if (!profile.suggestedThemes.includes(theme)) return profile;
  return {
    ...profile,
    suggestedThemes: profile.suggestedThemes.filter((item) => item !== theme),
    themes:
      action === "confirm" ? prepend(profile.themes, theme, 5) : profile.themes,
    dismissedThemes:
      action === "dismiss"
        ? prepend(profile.dismissedThemes, theme, 10)
        : profile.dismissedThemes,
  };
}

export function toSyntheticContext(
  profile: Profile,
  language: Persona["language"],
): SyntheticContext {
  return {
    interests: profile.interests,
    themes: profile.themes,
    groupSize: profile.groupSize,
    freeOnly: profile.freeOnly,
    busy: profile.busy,
    language,
    recentIntents: profile.recentIntents,
    ...(profile.custom ? { custom: true } : {}),
  };
}

export type FeedbackAction =
  "save" | "unsave" | "decline" | "plan" | "complete" | "remove";
export function applyFeedback(
  profile: Profile,
  activityId: string,
  action: FeedbackAction,
): Profile {
  if (profile.safetyActive || !catalogue.some(({ id }) => id === activityId))
    return profile;
  const withoutActivity = (items: string[]) =>
    items.filter((id) => id !== activityId);
  switch (action) {
    case "save":
      return {
        ...profile,
        saved: prepend(profile.saved, activityId, 24),
        declined: withoutActivity(profile.declined),
      };
    case "unsave":
      return { ...profile, saved: withoutActivity(profile.saved) };
    case "decline":
      return {
        ...profile,
        declined: prepend(profile.declined, activityId, 24),
        saved: withoutActivity(profile.saved),
        planned: withoutActivity(profile.planned),
      };
    case "plan":
      if (profile.planned.length >= 5 || profile.completed.includes(activityId))
        return profile;
      return {
        ...profile,
        planned: prepend(profile.planned, activityId, 5),
        declined: withoutActivity(profile.declined),
      };
    case "complete":
      return {
        ...profile,
        planned: withoutActivity(profile.planned),
        completed: prepend(profile.completed, activityId, 24),
      };
    case "remove":
      return { ...profile, planned: withoutActivity(profile.planned) };
  }
}

export type Recommendation = Activity & { score: number; reason: string };
const groupScore: Record<GroupSize, Partial<Record<GroupSize, number>>> = {
  solo: { solo: 7, flexible: 1, small: -5, large: -8, "one-to-one": -2 },
  "one-to-one": { "one-to-one": 7, solo: 3, small: 2, large: -7, flexible: 1 },
  small: { small: 7, "one-to-one": 4, flexible: 2, solo: 1, large: -6 },
  large: { large: 7, flexible: 5, small: 3 },
  flexible: { flexible: 3, small: 2 },
};

export function rankCatalogue(
  profile: Profile,
  entries: readonly Activity[] = catalogue,
): Recommendation[] {
  if (profile.safetyActive) return [];
  const completedCategories = new Set(
    entries
      .filter(({ id }) => profile.completed.includes(id))
      .map(({ category }) => category),
  );
  const pending = entries
    .filter(
      ({ id, cost }) =>
        !profile.declined.includes(id) &&
        !profile.completed.includes(id) &&
        (!profile.freeOnly || cost === "free"),
    )
    .filter(
      ({ id, groupSize }) =>
        profile.groupSize !== "solo" ||
        groupSize === "solo" ||
        groupSize === "flexible" ||
        profile.planned.includes(id),
    )
    .map((activity): Recommendation => {
      const {
        access,
        category,
        cost,
        format,
        groupSize,
        id,
        interests,
        minutes,
      } = activity;
      const matches = profile.interests.filter((interest) =>
        interests.includes(interest),
      );
      const bestInterest = matches[0];
      const interestWeight = bestInterest
        ? Math.max(4, 10 - profile.interests.indexOf(bestInterest) * 2)
        : 0;
      const compatible = groupScore[profile.groupSize][groupSize] ?? 0;
      const score =
        interestWeight +
        Math.max(0, matches.length - 1) * 2 +
        compatible +
        (access === "seated" ? 2 : 0) +
        (cost === "free" ? 2 : 0) +
        (format === "online" || format === "flexible" ? 1 : 0) +
        (profile.saved.includes(id) ? 3 : 0) +
        (completedCategories.has(category) ? 2 : 0) +
        (profile.busy && minutes > 30 ? -8 : 0);
      const reasons = [
        bestInterest ? `Matches your interest in ${bestInterest}` : "",
        compatible >= 4
          ? `${groupSizeLabels[groupSize]} fits your preference`
          : "",
        profile.busy && minutes <= 30 ? "Fits a short break in your week" : "",
        profile.freeOnly && cost === "free" ? "Free" : "",
      ].filter(Boolean);
      return {
        ...activity,
        score,
        reason: reasons.length
          ? reasons.join(" · ")
          : "An alternative to explore at your own pace",
      };
    });

  // A matching interest can earn several high scores. Spread those across different kinds of activity.
  const categoryUsage = new Map<string, number>();
  const ranked: Recommendation[] = [];
  while (pending.length) {
    pending.sort((first, second) => {
      const firstScore =
        first.score - 5 * (categoryUsage.get(first.category) ?? 0);
      const secondScore =
        second.score - 5 * (categoryUsage.get(second.category) ?? 0);
      return secondScore - firstScore || first.id.localeCompare(second.id);
    });
    const next = pending.shift();
    if (!next) break;
    categoryUsage.set(
      next.category,
      (categoryUsage.get(next.category) ?? 0) + 1,
    );
    ranked.push(next);
  }
  return ranked;
}

export function weeklyPlan(
  profile: Profile,
  entries: readonly Activity[] = catalogue,
) {
  if (profile.safetyActive)
    return { planned: [], completed: [], suggestions: [] };
  const byId = new Map(entries.map((activity) => [activity.id, activity]));
  const findActivities = (ids: string[]) =>
    ids.flatMap((id) => {
      const activity = byId.get(id);
      return activity ? [activity] : [];
    });
  const available = Math.max(
    0,
    (profile.busy ? 1 : 3) - profile.planned.length,
  );
  return {
    planned: findActivities(profile.planned),
    completed: findActivities(profile.completed),
    suggestions: rankCatalogue(profile, entries)
      .filter(
        ({ id, minutes }) =>
          !profile.planned.includes(id) && (!profile.busy || minutes <= 30),
      )
      .slice(0, available),
  };
}
