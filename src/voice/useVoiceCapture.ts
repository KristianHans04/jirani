import { useCallback, useEffect, useRef, useState } from "react";

export const languageTags = { en: "en-KE", sw: "sw-KE" } as const;
export type VoiceLanguage = keyof typeof languageTags;

const TICK_MS = 100;
const ONSET_LEVEL = 0.02;
const SILENCE_TICKS = 8;
const MIN_SPEECH_TICKS = 3;
const MAX_CAPTURE_MS = 20_000;
const INTERRUPT_LEVEL = 0.08;
const INTERRUPT_TICKS = 7;

const MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

export interface CaptureFixture {
  mode?: "ready" | "denied";
  starts: number;
  emit?: () => void;
}

declare global {
  interface Window {
    voiceCaptureTest: CaptureFixture | undefined;
  }
}

function pickMime() {
  for (const type of MIME_TYPES)
    if (MediaRecorder.isTypeSupported(type)) return type;
  return "";
}

export function useVoiceCapture({
  enabled = true,
  onUtterance,
  onInterrupt,
}: {
  enabled?: boolean;
  onUtterance: (audio: Blob) => void;
  onInterrupt?: () => void;
}) {
  const supported =
    typeof window !== "undefined" &&
    typeof window.MediaRecorder === "function" &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  const [access, setAccess] = useState<
    "idle" | "requesting" | "granted" | "denied"
  >("idle");
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const stream = useRef<MediaStream | null>(null);
  const context = useRef<AudioContext | null>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const mode = useRef<"idle" | "listening" | "capturing">("idle");
  const ticks = useRef({
    speech: 0,
    silence: 0,
    speechSeen: 0,
    captureMs: 0,
    interrupt: 0,
  });
  const discard = useRef(false);
  const enabledRef = useRef(enabled);
  const onUtteranceRef = useRef(onUtterance);
  const onInterruptRef = useRef(onInterrupt);
  enabledRef.current = enabled;
  onUtteranceRef.current = onUtterance;
  onInterruptRef.current = onInterrupt;

  const teardown = useCallback(() => {
    clearInterval(timer.current);
    timer.current = undefined;
    mode.current = "idle";
    chunks.current = [];
    const active = recorder.current;
    recorder.current = null;
    if (active && active.state !== "inactive") {
      discard.current = true;
      try {
        active.stop();
      } catch {
        // The recorder may already have released the microphone.
      }
    }
    void context.current?.close().catch(() => undefined);
    context.current = null;
    analyser.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setListening(false);
  }, []);

  const stop = useCallback(() => {
    teardown();
    setAccess("idle");
  }, [teardown]);

  useEffect(() => teardown, [teardown]);

  const beginCapture = useCallback(() => {
    const stream_ = stream.current;
    if (!stream_ || recorder.current) return;
    chunks.current = [];
    discard.current = false;
    ticks.current.silence = 0;
    ticks.current.speechSeen = 0;
    ticks.current.captureMs = 0;
    try {
      const mime = pickMime();
      const active = new MediaRecorder(
        stream_,
        mime ? { mimeType: mime } : undefined,
      );
      active.ondataavailable = (event) => {
        if (event.data.size) chunks.current.push(event.data);
      };
      active.onstop = () => {
        recorder.current = null;
        mode.current = "listening";
        const audio = new Blob(chunks.current, {
          type: active.mimeType || "audio/webm",
        });
        chunks.current = [];
        if (!discard.current && audio.size > 0) {
          discard.current = true;
          onUtteranceRef.current(audio);
        }
      };
      recorder.current = active;
      mode.current = "capturing";
      active.start(250);
    } catch {
      mode.current = "listening";
    }
  }, []);

  useEffect(() => {
    if (!stream.current || window.voiceCaptureTest) return;
    if (enabled) setListening(true);
  }, [enabled]);

  const tick = useCallback(() => {
    const data = analyser.current;
    if (!data) return;
    const samples = new Uint8Array(data.fftSize);
    data.getByteTimeDomainData(samples);
    let sum = 0;
    for (const value of samples) {
      const centered = (value - 128) / 128;
      sum += centered * centered;
    }
    const rms = Math.sqrt(sum / samples.length);
    const counter = ticks.current;

    if (!enabledRef.current) {
      if (onInterruptRef.current && rms > INTERRUPT_LEVEL) {
        counter.interrupt += 1;
        if (counter.interrupt >= INTERRUPT_TICKS) {
          counter.interrupt = 0;
          onInterruptRef.current();
        }
      } else counter.interrupt = 0;
      return;
    }

    if (mode.current === "listening") {
      if (rms > ONSET_LEVEL) {
        counter.speech += 1;
        if (counter.speech >= 2) {
          counter.speech = 0;
          beginCapture();
        }
      } else counter.speech = 0;
      return;
    }

    if (mode.current === "capturing") {
      counter.captureMs += TICK_MS;
      if (rms > ONSET_LEVEL) {
        counter.speechSeen += 1;
        counter.silence = 0;
      } else counter.silence += 1;
      const done =
        counter.captureMs >= MAX_CAPTURE_MS ||
        (counter.silence >= SILENCE_TICKS &&
          counter.speechSeen >= MIN_SPEECH_TICKS);
      const empty =
        counter.silence >= SILENCE_TICKS &&
        counter.speechSeen < MIN_SPEECH_TICKS;
      if (done || empty) {
        mode.current = "idle";
        if (empty) discard.current = true;
        try {
          recorder.current?.stop();
        } catch {
          mode.current = "listening";
        }
      }
    }
  }, [beginCapture]);

  const request = useCallback(async () => {
    if (access === "requesting" || stream.current) return;
    const fixture = window.voiceCaptureTest;
    if (fixture) {
      fixture.starts += 1;
      if (fixture.mode === "denied") {
        setAccess("denied");
        setNotice("Microphone access was denied. You can type your message.");
        return;
      }
      fixture.emit = () =>
        onUtteranceRef.current(
          new Blob([new Uint8Array([1, 2, 3, 4])], { type: "audio/webm" }),
        );
      setNotice("");
      setAccess("granted");
      setListening(true);
      return;
    }
    if (!supported) {
      setNotice(
        "Voice capture is unavailable in this browser. Type your message.",
      );
      return;
    }
    setAccess("requesting");
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const audioContext = new AudioContext();
      const source = audioContext.createMediaStreamSource(media);
      const analyserNode = audioContext.createAnalyser();
      analyserNode.fftSize = 1024;
      source.connect(analyserNode);
      stream.current = media;
      context.current = audioContext;
      analyser.current = analyserNode;
      mode.current = "listening";
      timer.current = setInterval(tick, TICK_MS);
      setNotice("");
      setAccess("granted");
      setListening(true);
    } catch {
      setAccess("denied");
      setNotice("Microphone access was denied. You can type your message.");
    }
  }, [access, supported, tick]);

  return {
    supported: supported || Boolean(window.voiceCaptureTest),
    access,
    listening,
    notice,
    request,
    stop,
  };
}
