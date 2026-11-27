import { useCallback, useEffect, useRef, useState } from "react";
import { languageTags, type VoiceLanguage } from "./useVoiceCapture";

export function useSpeechPlayback(
  language: VoiceLanguage = "en",
  voiceURI?: string,
) {
  const supported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined";
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState("");

  const release = useCallback(() => {
    clearTimeout(timeout.current);
    const active = current.current;
    current.current = null;
    if (active) {
      active.onend = active.onerror = null;
      window.speechSynthesis.cancel();
    }
  }, []);

  const stop = useCallback(() => {
    release();
    setSpeaking(false);
  }, [release]);

  useEffect(() => release, [release]);

  const play = (message: string) => {
    if (!supported) return false;
    stop();
    setNotice("");
    try {
      const utterance = new SpeechSynthesisUtterance(message);
      utterance.lang = languageTags[language];
      utterance.rate = 0.95;

      const voices = window.speechSynthesis.getVoices();
      const voice =
        (voiceURI
          ? voices.find((entry) => entry.voiceURI === voiceURI)
          : undefined) ??
        voices.find(
          (entry) =>
            entry.localService &&
            entry.lang.toLowerCase() === utterance.lang.toLowerCase(),
        ) ??
        voices.find(
          (entry) =>
            entry.localService && entry.lang.toLowerCase().startsWith(language),
        ) ??
        voices.find((entry) => entry.lang.toLowerCase().startsWith(language));
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      }

      utterance.onend = () => {
        if (current.current !== utterance) return;
        clearTimeout(timeout.current);
        current.current = null;
        setSpeaking(false);
      };
      utterance.onerror = () => {
        if (current.current !== utterance) return;
        stop();
        setNotice("Voice playback stopped. The reply is available as text.");
      };

      current.current = utterance;
      setSpeaking(true);
      timeout.current = setTimeout(() => {
        stop();
        setNotice("Voice playback stopped. The reply is available as text.");
      }, 24_000);
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      stop();
      setNotice(
        "Voice playback is unavailable. The reply is available as text.",
      );
      return false;
    }
  };

  return { play, stop, speaking, supported, notice };
}
