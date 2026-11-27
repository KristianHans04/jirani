import { rankCatalogue, weeklyPlan, type Profile } from "./profile";
import type { Activity } from "./types";

export type ChatLink = { title: string; url: string };

export function recommendInChat(
  profile: Profile,
  entries: Activity[],
  plan: boolean,
  seen: string[],
) {
  const matches = (entry: Activity) =>
    entry.interests.some((interest) => profile.interests.includes(interest));
  if (!profile.interests.length)
    return {
      text: "What do you enjoy doing? I can start there and suggest something that fits.",
    };
  const ranked = rankCatalogue(profile, entries);
  const activity =
    ranked.find((entry) => matches(entry) && !seen.includes(entry.id)) ??
    ranked.find(matches);
  const verified = entries.find(
    (entry) =>
      entry.status === "verified" &&
      entry.url &&
      matches(entry) &&
      !seen.includes(entry.id),
  );
  const link: ChatLink | undefined = verified?.url
    ? { title: verified.name, url: verified.url }
    : undefined;
  const photo = profile.interests.includes("photography");
  const company =
    profile.groupSize === "solo"
      ? "on your own"
      : profile.groupSize === "small"
        ? "with a friend or two"
        : "with someone you know";
  const photoIdea =
    seen.includes("photographers-association-ke") && !plan
      ? `Pick one theme, like doors or reflections, and take three photos ${company}. If you go with someone, compare your favourite shots over a chat afterwards.`
      : `Try a short photo walk ${company}. Pick a route you know and give yourselves one thing to look for, like interesting shadows.${profile.freeOnly ? " All you need is a phone or camera you already have." : ""}`;
  const option = photo
    ? photoIdea
    : activity
      ? activity.status === "verified"
        ? `You could look at ${activity.name} and check whether anything fits your schedule and budget.`
        : `Set aside ${Math.min(activity.minutes, 45)} minutes for ${activity.interests.find((interest) => profile.interests.includes(interest))}, ${company}. That’s enough time to see if you’d enjoy doing it again.`
      : "An easy start could be asking someone you know to spend half an hour on that interest together.";
  if (!plan) {
    const resource =
      link && photo
        ? " The association’s site is a place to read about the photography community."
        : "";
    return { text: option + resource, link, id: verified?.id ?? activity?.id };
  }
  const followUp = weeklyPlan(profile, entries).suggestions.find(
    (entry) =>
      matches(entry) &&
      entry.id !== activity?.id &&
      entry.status === "fictional",
  );
  return {
    text: `This week, pick one day for a small first step. ${option}${followUp && !photo ? " If you have room later in the week, pick a different interest for a second short session." : " If it feels worth repeating, leave a little time for it next week."}`,
    link,
    id: verified?.id ?? activity?.id,
  };
}
