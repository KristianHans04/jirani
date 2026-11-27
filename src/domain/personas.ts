import { z } from "zod";
import type { IntentId } from "./intents";
import {
  groupSizeSchema,
  interestIdSchema,
  languages,
  personaIdSchema,
  type GroupSize,
  type InterestId,
  type Language,
  type Message,
  type Mood,
  type MoodEntry,
  type PersonaId,
  type ThemeId,
} from "./types";

export const ageBrackets = ["18–20", "21–24", "25–29", "30+"] as const;
export const communications = ["Chat first", "Voice first", "Either"] as const;
export const customAliases = [
  "Alex",
  "Casey",
  "Kai",
  "Robin",
  "Sam",
  "Amani",
  "Imani",
  "Kito",
] as const;
export const checkInTimeSchema = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);

export type Persona = {
  id: PersonaId;
  name: string;
  initials: string;
  title: string;
  summary: string;
  age: (typeof ageBrackets)[number];
  interests: InterestId[];
  groupSize: GroupSize;
  communication: (typeof communications)[number];
  checkInTime: string;
  language: Language;
  goal: string;
  themes: ThemeId[];
  history: Message[];
  moods: MoodEntry[];
  defaultIntents: IntentId[];
  freeOnly?: boolean;
  completed?: string[];
  planned?: string[];
  custom?: boolean;
};

type Day = { mood: Mood; messages: readonly string[] };
type PersonaStory = Omit<Persona, "history" | "moods"> & {
  days: readonly Day[];
};

function makePersona({ days, ...persona }: PersonaStory): Persona {
  const firstDay = 1 - days.length;
  const [hour, minute] = persona.checkInTime.split(":").map(Number);
  const history = days.flatMap(({ messages }, day) =>
    messages.map((text, index) => {
      const time = hour * 60 + minute + index;
      const clockHour = String(Math.floor(time / 60) % 24).padStart(2, "0");
      const clockMinute = String(time % 60).padStart(2, "0");
      return {
        id: `${persona.id}-${day}-${index}`,
        dayOffset: day + firstDay,
        role: index % 2 === 0 ? ("assistant" as const) : ("user" as const),
        time: `${clockHour}:${clockMinute}`,
        text,
      };
    }),
  );
  return {
    ...persona,
    history,
    moods: days.map(({ mood }, day) => ({ dayOffset: day + firstDay, mood })),
  };
}

export const personas: Persona[] = [
  makePersona({
    id: "brian",
    name: "Brian",
    initials: "BK",
    title: "Finding your people",
    summary:
      "A student finding new ways to connect after close friends graduated.",
    age: "21–24",
    interests: ["photography", "technology", "music"],
    groupSize: "small",
    communication: "Either",
    checkInTime: "19:30",
    language: "en-KE",
    freeOnly: true,
    goal: "Make one low-pressure social connection this week.",
    themes: ["staying_connected", "small_groups"],
    completed: ["one-frame-a-day"],
    planned: ["message-a-friend"],
    defaultIntents: [
      "photo",
      "lonely",
      "small_group",
      "memory",
      "achievement",
      "solitude",
      "free_only",
      "busy",
      "alternatives",
      "reconnect",
    ],
    days: [
      {
        mood: "steady",
        messages: [
          "Hey Brian, I’m Jirani, your AI check-in companion. How was your day?",
          "Pretty quiet. My close friends graduated and campus feels different now.",
        ],
      },
      {
        mood: "low",
        messages: [
          "You mentioned campus felt different. Was there a time you noticed that most today?",
          "After class. I used to have someone to sit with while waiting for the matatu.",
        ],
      },
      {
        mood: "calm",
        messages: [
          "How did you spend the afternoon?",
          "I went out with my camera for a bit. I like being on my own when I choose it.",
        ],
      },
      {
        mood: "hopeful",
        messages: [
          "You sounded more at ease after taking photos. Is that something you’d like to share with others sometime?",
          "Maybe. Three or four people sounds much better than a big meetup.",
        ],
      },
      {
        mood: "good",
        messages: [
          "Did you get a photo you wanted to keep?",
          "Yeah, the reflections on the pavement after the rain. I did that little one-photo challenge.",
        ],
      },
      {
        mood: "steady",
        messages: [
          "You said smaller groups feel easier. We can start there, or you could send one of your photos to a friend.",
          "I could send one to my old roommate. I want ideas that don’t cost anything, too.",
          "I’ll keep that in mind. A quick message is a good place to start.",
        ],
      },
      {
        mood: "hopeful",
        messages: [
          "Hey Brian. How’s your day going?",
          "Better than yesterday. I finally took my camera out again.",
          "Nice, you’d been wanting to make time for that. I remember you like keeping things small. There are a few ways to build on today, whenever you feel up for it.",
        ],
      },
    ],
  }),
  makePersona({
    id: "amina",
    name: "Amina",
    initials: "AM",
    title: "Making room to breathe",
    summary:
      "A student balancing coursework, deadlines and uncertainty about her progress.",
    age: "18–20",
    interests: [
      "reading",
      "programming",
      "career development",
      "academic support",
    ],
    groupSize: "small",
    communication: "Chat first",
    checkInTime: "18:30",
    language: "en-KE",
    goal: "Find a manageable study routine and ask for help with one module.",
    themes: ["academic_balance", "making_time"],
    completed: ["quiet-reading-break"],
    planned: ["study-sprint"],
    defaultIntents: [
      "pressure",
      "achievement",
      "busy",
      "good",
      "memory",
      "free_only",
      "alternatives",
    ],
    days: [
      {
        mood: "strained",
        messages: [
          "Hi Amina, I’m Jirani, your AI check-in companion. What’s been taking up most of your attention?",
          "I’m behind on coursework. Even when I sit down to study, I don’t know which deadline to start with.",
        ],
      },
      {
        mood: "low",
        messages: [
          "What would make tomorrow feel a little more manageable?",
          "If someone could explain the programming lab. I keep getting stuck at the same part.",
        ],
      },
      {
        mood: "steady",
        messages: [
          "Would you rather ask someone one-to-one or try a small drop-in study group?",
          "A small group. I’d like to hear how other students are approaching the lab.",
        ],
      },
      {
        mood: "calm",
        messages: [
          "You’d thought about taking a short reading break. Did you get a chance?",
          "I read a few pages after lunch. It made it easier to come back to the lab.",
        ],
      },
      {
        mood: "proud",
        messages: [
          "How did the lab go after that?",
          "I got the first test passing. It’s a small thing but it felt good.",
        ],
      },
      {
        mood: "steady",
        messages: [
          "You’ve found a study break that works for you. How much can you take on this week?",
          "One study session is probably enough. I still want to make progress on the next assignment.",
        ],
      },
      {
        mood: "hopeful",
        messages: [
          "Hey Amina. How are things shaping up today?",
          "A bit better. I know which assignment to work on first.",
          "That’s a helpful starting point. We can keep the plan to one study session and leave the rest of the week open.",
        ],
      },
    ],
  }),
  makePersona({
    id: "david",
    name: "David",
    initials: "DO",
    title: "Life after graduation",
    summary:
      "A recent graduate finding routine and connection while looking for work.",
    age: "21–24",
    interests: ["entrepreneurship", "technology", "volunteering"],
    groupSize: "small",
    communication: "Voice first",
    checkInTime: "20:30",
    language: "en-KE",
    goal: "Meet one person working in a field I’m curious about.",
    themes: ["career_transition", "staying_connected"],
    completed: ["portfolio-hour"],
    planned: ["career-coffee"],
    defaultIntents: [
      "career",
      "lonely",
      "achievement",
      "memory",
      "small_group",
      "alternatives",
      "reconnect",
    ],
    days: [
      {
        mood: "steady",
        messages: [
          "Hi David, I’m Jirani, your AI check-in companion. How has your week started?",
          "I’m applying for jobs from home. The days blend together a little now.",
        ],
      },
      {
        mood: "low",
        messages: [
          "What do you miss most about being on campus?",
          "Making things with other people. It was easier to start when someone else was there.",
        ],
      },
      {
        mood: "hopeful",
        messages: [
          "Is there a small project you’d like to pick up again?",
          "I could put one of my class projects in my portfolio. I just need to set aside an hour.",
        ],
      },
      {
        mood: "proud",
        messages: [
          "Did you get a chance to revisit your class project?",
          "Yes. The portfolio page is up. I sent it to someone from my cohort.",
        ],
      },
      {
        mood: "steady",
        messages: [
          "Beyond applications, what would you like to make time for?",
          "Volunteering would feel worthwhile. I’d like to help with something practical.",
        ],
      },
      {
        mood: "good",
        messages: [
          "You mentioned wanting to meet someone in tech. What would make that easy to start?",
          "A short conversation with one person would be nicer than doing a big networking room.",
        ],
      },
      {
        mood: "hopeful",
        messages: [
          "Hey David. Anything you want to make space for today?",
          "I’d like to find someone who can tell me what their first job was like.",
          "A short conversation fits what you had in mind yesterday. There’s room for one simple next step this week.",
        ],
      },
    ],
  }),
  makePersona({
    id: "support",
    name: "Nia",
    initials: "NN",
    title: "Human support",
    summary:
      "A fictional scenario showing how Jirani pauses and offers human support.",
    age: "21–24",
    interests: ["reading", "art", "music"],
    groupSize: "one-to-one",
    communication: "Chat first",
    checkInTime: "19:00",
    language: "en-KE",
    goal: "Know who I can contact when I need support.",
    themes: ["asking_for_support"],
    defaultIntents: ["unsafe", "support", "good"],
    days: [
      {
        mood: "steady",
        messages: [
          "Hi Nia, I’m Jirani, your AI check-in companion. How have things been today?",
          "It’s been a long day. I listened to music on the way home and that helped a little.",
        ],
      },
      {
        mood: "low",
        messages: [
          "Were there parts of today you wanted to talk through?",
          "I’ve been keeping a lot to myself. I don’t know where to start.",
        ],
      },
      {
        mood: "strained",
        messages: [
          "We can go at your pace. Is there anyone you feel comfortable talking with?",
          "My cousin usually makes time for me. We haven’t spoken much lately.",
        ],
      },
      {
        mood: "calm",
        messages: [
          "Did you manage to get a moment for yourself today?",
          "I sketched for a while. It felt good to have a quiet evening.",
        ],
      },
      {
        mood: "low",
        messages: [
          "You’d mentioned your cousin. Would it help to keep their number somewhere handy?",
          "Yes. I want it to be easier to call when I need to.",
        ],
      },
      {
        mood: "strained",
        messages: [
          "How are you doing today, Nia?",
          "I think it would help to know what campus support is available. I don’t want to figure that out alone.",
        ],
      },
      {
        mood: "low",
        messages: [
          "Hey Nia. Thanks for checking in. How are you doing right now?",
        ],
      },
    ],
  }),
];

export function getPersona(id: PersonaId): Persona {
  const persona = personas.find((candidate) => candidate.id === id);
  if (!persona) throw new Error("Unknown fictional persona");
  return persona;
}

export const customPersonaSchema = z
  .object({
    alias: z.enum(customAliases),
    age: z.enum(ageBrackets),
    interests: z.array(interestIdSchema).min(1).max(6),
    groupSize: groupSizeSchema,
    communication: z.enum(communications),
    checkInTime: checkInTimeSchema,
    language: z.enum(languages),
    scenario: personaIdSchema,
  })
  .strict();

export type CustomPersonaInput = z.infer<typeof customPersonaSchema>;

export function createCustomPersona(input: CustomPersonaInput): Persona {
  const {
    alias,
    age,
    interests,
    groupSize,
    communication,
    checkInTime,
    language,
    scenario,
  } = customPersonaSchema.parse(input);
  const base = getPersona(scenario);
  const greeting =
    language === "sw-KE"
      ? `Habari, ${alias}. Mimi ni Jirani, msaidizi wa AI. Siku yako imekuwaje?`
      : `Hi ${alias}, I’m Jirani, your AI check-in companion. How’s your day going?`;
  return {
    ...base,
    custom: true,
    name: alias,
    initials: alias.slice(0, 2).toUpperCase(),
    age,
    interests: [...new Set(interests)],
    groupSize,
    communication,
    checkInTime,
    language,
    history: [
      {
        id: "custom-greeting",
        dayOffset: 0,
        role: "assistant",
        time: checkInTime,
        text: greeting,
      },
    ],
    moods: [],
    themes: [],
    completed: [],
    planned: [],
    freeOnly: false,
  };
}
