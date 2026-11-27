import { z } from "zod";

export const personaIds = ["brian", "amina", "david", "support"] as const;
export const personaIdSchema = z.enum(personaIds);
export type PersonaId = z.infer<typeof personaIdSchema>;
export const conversationScopeSchema = z.union([
  personaIdSchema,
  z.literal("conversation"),
]);
export type ConversationScope = z.infer<typeof conversationScopeSchema>;

export const interestIds = [
  "photography",
  "technology",
  "music",
  "reading",
  "programming",
  "career development",
  "entrepreneurship",
  "volunteering",
  "art",
  "fitness",
  "outdoors",
  "academic support",
  "social connection",
] as const;
export const interestIdSchema = z.enum(interestIds);
export type InterestId = z.infer<typeof interestIdSchema>;

export const themeLabels = {
  staying_connected: "Staying connected after a change",
  small_groups: "Starting with smaller groups",
  academic_balance: "Making coursework feel manageable",
  career_transition: "Finding a routine after graduation",
  creative_time: "Making room for creativity",
  choosing_solitude: "Making space for chosen solitude",
  making_time: "Choosing commitments that fit",
  money_matters: "Keeping activities affordable",
  asking_for_support: "Reaching out for support",
  keeping_in_touch: "Reconnecting with a trusted person",
} as const;
export const themeIds = Object.keys(themeLabels) as [
  keyof typeof themeLabels,
  ...(keyof typeof themeLabels)[],
];
export const themeIdSchema = z.enum(themeIds);
export type ThemeId = z.infer<typeof themeIdSchema>;

export const groupSizes = [
  "solo",
  "one-to-one",
  "small",
  "large",
  "flexible",
] as const;
export const groupSizeSchema = z.enum(groupSizes);
export type GroupSize = z.infer<typeof groupSizeSchema>;
export const groupSizeLabels: Record<GroupSize, string> = {
  solo: "Solo",
  "one-to-one": "One-to-one",
  small: "Small group",
  large: "Larger group",
  flexible: "Group size varies",
};

export const moodLabels = {
  steady: "Steady",
  hopeful: "Hopeful",
  good: "Good",
  proud: "Proud",
  low: "Low",
  strained: "Under pressure",
  calm: "Calm",
} as const;
export type Mood = keyof typeof moodLabels;
export type MoodEntry = { dayOffset: number; mood: Mood; date?: string };
export type Message = {
  id: string;
  dayOffset: number;
  time: string;
  role: "assistant" | "user";
  text: string;
  voice?: boolean;
};
export const languages = ["en-KE", "sw-KE"] as const;
export type Language = (typeof languages)[number];

const observationIds = [
  "good",
  "lonely",
  "pressure",
  "solitude",
  "achievement",
  "photo",
  "reconnect",
  "career",
] as const;
export const observationIdSchema = z.enum(observationIds);
export type ObservationId = z.infer<typeof observationIdSchema>;

export const profileContextSchema = z
  .object({
    interests: z.array(interestIdSchema).max(6).optional(),
    themes: z.array(themeIdSchema).max(5).optional(),
    groupSize: groupSizeSchema.optional(),
    language: z.enum(languages).optional(),
    custom: z.literal(true).optional(),
    recentIntents: z.array(observationIdSchema).max(4).optional(),
    freeOnly: z.boolean().optional(),
    busy: z.boolean().optional(),
  })
  .strict();
export const syntheticContextSchema = profileContextSchema;
export type SyntheticContext = z.infer<typeof syntheticContextSchema>;

export type Activity = {
  id: string;
  name: string;
  description: string;
  category: string;
  interests: InterestId[];
  location: string;
  groupSize: GroupSize;
  minutes: number;
  cost: "free" | "low-cost" | "varies";
  accessibility: string;
  format: "in-person" | "online" | "flexible";
  status: "fictional" | "verified";
  nextStep: string;
  url?: string;
  verifiedAt?: string;
  access?: "seated" | "active" | "confirm";
  estimated?: boolean;
};

export type SupportResource = {
  id: string;
  name: string;
  description: string;
  kind: "emergency" | "helpline" | "campus" | "trusted";
  phones?: string[];
  phoneLinks?: string[];
  url?: string;
  verifiedAt?: string;
};
