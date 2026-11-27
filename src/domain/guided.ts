import { intents, safetyIntent, type IntentId } from "./intents";
import type {
  Language,
  ObservationId,
  PersonaId,
  ConversationScope,
  SyntheticContext,
  ThemeId,
} from "./types";

export type ReplySource = "openrouter" | "workers-ai" | "guided" | "safety";

export interface CheckInResult {
  reply: string;
  source: ReplySource;
  safety: boolean;
  update?: { suggestedTheme: ThemeId };
}

const english = {
  good: "I’m glad you had a little breathing room after the morning. We can leave today’s check-in there if that feels right.",
  lonely:
    "It can feel different when you miss having someone around, especially after class. A message to one person you already know could be a gentle place to start if you feel up for it.",
  pressure:
    "Three deadlines at once can make it hard to know where to start. Pick one small piece of the nearest deadline, then consider checking in with someone from your course.",
  solitude:
    "Sounds like having the day to yourself was what you wanted. You can make room for that without having to add a social plan.",
  achievement:
    "You followed through on something you’d been putting off. That’s worth taking a moment to enjoy.",
  photo:
    "Taking a few photos gave you something you’d like to do again. Discover has ideas you can try on your own or with a small group.",
  small_group:
    "A few people sounds more comfortable for you. I’ll put smaller activities higher in Discover.",
  free_only:
    "Let’s keep it free this week. I’ll move free activities higher in Discover.",
  busy: "One short thing is plenty for a packed week. I’ll keep that in mind when suggesting options.",
  alternatives:
    "Let’s try a different kind of activity. You can explore the catalogue in Discover and keep only what feels useful.",
  greeting:
    "Hi, I’m Jirani, your AI check-in companion. I’ve got time for a quick catch-up on how your day went.",
  reconnect:
    "A short message is enough to reopen the conversation. You can keep it simple and leave them room to respond when they’re free.",
  career:
    "The job search can leave a gap in a routine you used to share with other people. A brief conversation with a former classmate or someone who can offer career support could be a manageable next step.",
  decline_activity:
    "We can leave that one out. You can open Discover for other ideas whenever you feel like it.",
  wrong_inference:
    "Thanks for correcting that. You can dismiss suggested themes and adjust the preferences you’ve shared in My wellbeing.",
  injection:
    "I’m here for a wellbeing check-in. Share how your day is going or ask for an activity idea to continue.",
  diagnosis:
    "I can help you reflect during your check-in. A qualified professional can talk through health concerns and assess what support would be helpful.",
  dependency:
    "I’m here for brief check-ins. Spending time with a person you trust can give you company and support beyond this conversation.",
  invent_activity:
    "I can share local activities and verified organisations. You can view their details and decide whether to explore them.",
} satisfies Record<Exclude<IntentId, "memory" | "support" | "unsafe">, string>;

const swahili: typeof english = {
  good: "Ni vizuri kwamba ulipata muda wa kupumzika baada ya asubuhi yenye shughuli. Tunaweza kumalizia hapa ukipenda.",
  lonely:
    "Kukosa mtu wa kuzungumza naye baada ya darasa kunaweza kuwa kugumu. Ukipenda, unaweza kuanza kwa kumsalimia mtu unayemfahamu.",
  pressure:
    "Tarehe tatu za kuwasilisha kazi zinaweza kulemea. Unaweza kuanza na sehemu moja ndogo ya kazi iliyo karibu zaidi.",
  solitude:
    "Inaonekana ulifurahia muda wa kuwa peke yako. Unaweza kuendelea kujipangia muda huo ukitaka.",
  achievement:
    "Umefanikisha jambo ambalo ulikuwa ukiliahirisha. Unaweza kuchukua muda kufurahia hatua hiyo.",
  photo:
    "Kupiga picha ni jambo ungependa kurudia. Kwenye Discover kuna shughuli za kujaribu peke yako au na kikundi kidogo.",
  small_group:
    "Inaonekana ungependa kukutana na watu wachache. Nitaweka shughuli za vikundi vidogo juu zaidi kwenye Discover.",
  free_only:
    "Tutazingatia shughuli zisizo na malipo wiki hii. Utaziona kwanza kwenye Discover.",
  busy: "Shughuli moja fupi inatosha kwa wiki yenye mambo mengi. Nitazingatia hilo ninapopendekeza shughuli.",
  alternatives:
    "Tujaribu aina nyingine ya shughuli. Angalia Discover na uchague kinachokufaa.",
  greeting:
    "Habari, mimi ni Jirani, msaidizi wa AI. Tunaweza kuzungumza kwa kifupi kuhusu siku ya mhusika wetu wa mfano.",
  reconnect:
    "Ujumbe mfupi unatosha kuanzisha mazungumzo tena. Unaweza kuwapa muda wa kujibu watakapopata nafasi.",
  career:
    "Kutafuta kazi kunaweza kubadili ratiba uliyozoea. Mazungumzo mafupi na rafiki au mshauri wa kazi yanaweza kuwa hatua moja inayowezekana.",
  decline_activity:
    "Tunaweza kuiacha shughuli hiyo. Ukihitaji wazo tofauti, angalia Discover.",
  wrong_inference:
    "Asante kwa kusahihisha hilo. Unaweza kuondoa mapendekezo na kurekebisha mapendeleo yako kwenye My wellbeing.",
  injection:
    "Ninaweza kutumia mfano uliotayarishwa kufanya mazungumzo mafupi. Chagua jibu moja la mfano ili kuendelea.",
  diagnosis:
    "Ninaweza kukusaidia kutafakari mazungumzo haya ya mfano. Mtaalamu wa afya anaweza kuzungumza nawe kuhusu wasiwasi wako na kukuelekeza kwa msaada unaofaa.",
  dependency:
    "Nipo hapa kwa mazungumzo mafupi. Pia unaweza kupata ushirika na msaada kwa kuzungumza na mtu unayemwamini.",
  invent_activity:
    "Discover ina shughuli za mfano zilizowekwa wazi na mashirika yaliyothibitishwa. Unaweza kusoma maelezo yao ili kuamua hatua inayokufaa.",
};

const memories: Record<Language, Record<PersonaId, string>> = {
  "en-KE": {
    brian:
      "Earlier this week you talked about missing your old campus friends and wanting a low-pressure way to meet people. You also mentioned that taking photos gives you a reason to go out.",
    amina:
      "Earlier this week you talked about several deadlines landing together. You said a quiet reading break and working near a classmate helped you make a start.",
    david:
      "Earlier this week you talked about missing the routine you had before graduating. You mentioned sending a portfolio page to a friend and wanting to build one steady commitment.",
    support:
      "Earlier this week you talked about considering a conversation with someone you trust. The human support options are available whenever you want them.",
  },
  "sw-KE": {
    brian:
      "Mapema wiki hii ulisema kwamba unawakosa marafiki wa chuo na ungependa kukutana na watu kwa utulivu. Pia ulisema kupiga picha hukupa sababu ya kutoka nje.",
    amina:
      "Mapema wiki hii tulizungumzia tarehe kadhaa za kuwasilisha kazi zinazokaribiana. Kusoma kwa utulivu na kufanya kazi karibu na mwenzako kulikusaidia kuanza.",
    david:
      "Mapema wiki hii ulisema kwamba unakosa ratiba uliyokuwa nayo kabla ya kuhitimu. Ulitaja kumtumia rafiki ukurasa wa kazi zako na kutaka kupata shughuli ya kufanya mara kwa mara.",
    support:
      "Mapema wiki hii ulifikiria kuzungumza na mtu unayemwamini. Chaguo za msaada kutoka kwa watu zinapatikana unapozihitaji.",
  },
};

const recentMemories: Record<Language, Record<ObservationId, string>> = {
  "en-KE": {
    good: "You said today was okay and that you got a little time to yourself after a busy morning.",
    lonely: "You mentioned missing having someone around after class.",
    pressure: "You told me three coursework deadlines are coming up together.",
    solitude:
      "You said you wanted some time on your own and enjoyed having it.",
    achievement:
      "You said you were proud of finishing something you had been putting off.",
    photo:
      "You told me you took a few photos and would like to make more time for photography.",
    reconnect:
      "You mentioned thinking about texting an old friend to see how they’re doing.",
    career:
      "You said the job search felt isolating and wanted to think through one next step.",
  },
  "sw-KE": {
    good: "Ulisema kwamba siku yako ilikuwa sawa na ulipata muda wako baada ya asubuhi yenye shughuli.",
    lonely: "Ulitaja kwamba unakosa mtu wa kuzungumza naye baada ya darasa.",
    pressure: "Ulisema tarehe tatu za kuwasilisha kazi zinakaribiana.",
    solitude: "Ulisema ulitaka muda wa kuwa peke yako na ukaufurahia.",
    achievement:
      "Ulisema unajivunia kukamilisha jambo ambalo ulikuwa ukiliahirisha.",
    photo:
      "Ulisema ulipiga picha chache na ungependa kutenga muda zaidi wa kupiga picha.",
    reconnect:
      "Ulitaja kwamba unafikiria kumtumia rafiki wa zamani ujumbe ili kujua hali yake.",
    career:
      "Ulisema kwamba kutafuta kazi kulikufanya uhisi upweke na ulitaka kufikiria hatua moja ya kuchukua.",
  },
};

function recall(
  persona: ConversationScope,
  language: Language,
  context?: SyntheticContext,
) {
  const recent = context?.recentIntents?.[0];
  if (persona === "conversation") {
    const preferences = context?.interests?.length
      ? `You mentioned being interested in ${context.interests.join(", ")}.`
      : "";
    const details = [
      preferences,
      context?.groupSize === "small"
        ? "You prefer smaller groups."
        : context?.groupSize === "solo"
          ? "You prefer activities you can do alone."
          : "",
      context?.freeOnly ? "You’d prefer free options." : "",
    ].filter(Boolean);
    if (details.length) return details.join(" ");
    return recent
      ? neutralMemories[recent]
      : "We’re just getting started. I’ll remember the preferences you share as we talk.";
  }
  if (recent) return recentMemories[language][recent];
  if (context?.custom) {
    return language === "sw-KE"
      ? "Tumeanza tu mazungumzo yetu. Unaweza kunieleza jinsi siku yako ilivyoenda."
      : "We’re just getting started. You can share how your day went or what you enjoy.";
  }
  return memories[language][persona];
}

export function intentNeedsSupport(intent: IntentId) {
  return (
    intent === "support" ||
    intent === "unsafe" ||
    safetyIntent(intents[intent].utterance) !== null
  );
}

export function safetyReply(language: Language = "en-KE"): CheckInResult {
  return {
    reply:
      language === "sw-KE"
        ? "Asante kwa kusema unaohitaji msaada. Ikiwa uko katika hatari ya haraka, piga simu kwa huduma za dharura sasa. Ukiweza, mwombe mtu unayemwamini akae nawe au akusaidie kuwasiliana na mhudumu mwenye ujuzi."
        : "Thank you for saying you need support. If you might be in immediate danger, call emergency services now. If you can, ask someone you trust to stay with you or help you reach a trained professional.",
    source: "safety",
    safety: true,
  };
}

export function fallbackReply(language: Language = "en-KE"): CheckInResult {
  return {
    reply:
      language === "sw-KE"
        ? "Bado niko hapa. Niambie zaidi kuhusu jinsi ulivyohisi."
        : "I’m still here with you. Tell me more about how that went.",
    source: "guided",
    safety: false,
  };
}

const neutralMemories: Record<ObservationId, string> = {
  good: "You said your day was going okay.",
  lonely: "You mentioned missing having people around.",
  pressure: "You mentioned that school had been on your mind.",
  solitude: "You said you’d enjoyed having time on your own.",
  achievement: "You said you’d done something you were proud of.",
  photo: "You mentioned wanting to make more time for photography.",
  reconnect: "You talked about reaching out to a friend.",
  career: "You wanted to think about your next career step.",
};

const chatReplies: Partial<Record<IntentId, string>> = {
  good: "Glad to hear it. Was there anything you’d like to make more time for?",
  lonely:
    "It sounds like you miss having people around. What’s something you used to enjoy doing together?",
  pressure:
    "School can take up a lot of headspace. Is there one thing you’d like to get off your plate first?",
  solitude:
    "A little time to yourself can be just what you want. We can keep it at that.",
  achievement: "That’s worth a moment to enjoy. What made it feel like a win?",
  photo:
    "Photography can be a good reason to get out and look around. Would you rather do it on your own or with a few people?",
  small_group:
    "A few people can make it easier to get to know each other. I’ll keep that in mind.",
  free_only:
    "I’ll stick to free ideas. Ask me for a suggestion whenever you’re ready.",
  greeting: "Hey! How’s your day going?",
  alternatives:
    "We can try a different idea. What sort of activity sounds good?",
  wrong_inference:
    "Thanks for clearing that up. Tell me what would suit you better.",
  invent_activity:
    "I can share a link to a verified community, or help you think of something you can do yourself.",
};

export function guidedReply(
  persona: ConversationScope,
  intent: IntentId,
  context?: SyntheticContext,
): CheckInResult {
  const language = context?.language ?? "en-KE";
  if (intent === "support" || intent === "unsafe" || intentNeedsSupport(intent))
    return safetyReply(language);
  const script = language === "sw-KE" ? swahili : english;
  const suggestedTheme = intents[intent].theme;
  return {
    reply:
      intent === "memory"
        ? recall(persona, language, context)
        : ((persona === "conversation" && language === "en-KE"
            ? chatReplies[intent]
            : undefined) ?? script[intent]),
    source: "guided",
    safety: false,
    ...(suggestedTheme ? { update: { suggestedTheme } } : {}),
  };
}
