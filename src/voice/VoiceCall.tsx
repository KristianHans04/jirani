import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Keyboard,
  Lock,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { CheckInResult } from "../domain/guided";
import { startRingtone } from "./ringtone";
import { useSpeechPlayback } from "./useSpeechPlayback";
import { useVoiceCapture } from "./useVoiceCapture";
import "./voice-call.css";

export type VoiceCallResult = {
  status: "completed" | "missed" | "declined" | "cancelled";
  direction: "incoming" | "outgoing";
  duration: number;
  time: string;
};

function elapsedLabel(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

export function VoiceCall({
  mode,
  onOpen,
  onSpeak,
  onSay,
  onClose,
  avatar,
}: {
  mode: VoiceCallResult["direction"];
  onOpen: () => Promise<CheckInResult | undefined>;
  onSpeak: (audio: Blob) => Promise<CheckInResult | undefined>;
  onSay: (phrase: string) => Promise<CheckInResult | undefined>;
  onClose: (result: VoiceCallResult) => void;
  avatar: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const initialFocus = useRef<HTMLButtonElement>(null);
  const activeFocus = useRef<HTMLHeadingElement>(null);
  const ended = useRef(false);
  const opened = useRef(false);
  const activeAt = useRef<number | null>(null);
  const requestedAt = useRef(Date.now());
  const onCloseRef = useRef(onClose);
  const [phase, setPhase] = useState<"ringing" | "connecting" | "active">(
    mode === "incoming" ? "ringing" : "connecting",
  );
  const [seconds, setSeconds] = useState(0);
  const [speaker, setSpeaker] = useState(true);
  const [typing, setTyping] = useState(false);
  const [input, setInput] = useState("");
  const [processing, setProcessing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reply, setReply] = useState<CheckInResult>();
  const turnPending = useRef(false);
  const activeSpeaker = useRef(true);
  const speech = useSpeechPlayback();
  const capture = useVoiceCapture({
    enabled: phase === "active" && !processing && !speech.speaking && !typing,
    onUtterance: (audio) => {
      void converse(() => onSpeak(audio));
    },
    onInterrupt: () => speech.stop(),
  });
  const { stop: stopMicrophone } = capture;
  const { stop: stopSpeech } = speech;
  const micUnavailable =
    capture.access === "denied" || (!capture.supported && phase === "active");

  const finish = useCallback(
    (status: VoiceCallResult["status"]) => {
      if (ended.current) return;
      ended.current = true;
      stopMicrophone();
      stopSpeech();
      onCloseRef.current({
        status,
        direction: mode,
        duration:
          activeAt.current === null
            ? 0
            : Math.floor((Date.now() - activeAt.current) / 1000),
        time: new Date(requestedAt.current).toISOString(),
      });
    },
    [mode, stopMicrophone, stopSpeech],
  );

  async function converse(
    turn: () => Promise<CheckInResult | undefined>,
  ): Promise<void> {
    if (turnPending.current || ended.current) return;
    turnPending.current = true;
    stopSpeech();
    setFailed(false);
    setProcessing(true);
    try {
      const answer = await turn();
      if (ended.current) return;
      if (!answer) return;
      if (answer.safety) {
        finish("completed");
        return;
      }
      setReply(answer);
      if (activeSpeaker.current) speech.play(answer.reply);
    } catch {
      if (!ended.current) setFailed(true);
    } finally {
      turnPending.current = false;
      if (!ended.current) setProcessing(false);
    }
  }

  function toggleSpeaker() {
    const next = !activeSpeaker.current;
    activeSpeaker.current = next;
    setSpeaker(next);
    if (!next) stopSpeech();
    else if (reply) speech.play(reply.reply);
  }

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    initialFocus.current?.focus();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);

  useEffect(() => {
    if (phase === "ringing") {
      const stopRing = startRingtone();
      const timer = setTimeout(() => finish("missed"), 30_000);
      return () => {
        clearTimeout(timer);
        stopRing();
      };
    }
    if (phase === "connecting") {
      const timer = setTimeout(() => {
        activeAt.current = Date.now();
        setPhase("active");
      }, 300);
      return () => clearTimeout(timer);
    }
    activeFocus.current?.focus();
    // Ask for the microphone straight away and let Jirani speak first.
    if (!opened.current) {
      opened.current = true;
      void capture.request();
      void converse(onOpen);
    }
    const timer = setInterval(
      () =>
        setSeconds(
          Math.floor((Date.now() - (activeAt.current ?? Date.now())) / 1000),
        ),
      1000,
    );
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const accept = () => setPhase("connecting");
  const end = () =>
    finish(
      phase === "ringing"
        ? "declined"
        : phase === "connecting"
          ? "cancelled"
          : "completed",
    );
  const status =
    phase === "ringing"
      ? "Incoming voice call"
      : phase === "connecting"
        ? "Connecting…"
        : processing
          ? "Thinking…"
          : speech.speaking
            ? "Speaking…"
            : capture.listening && !typing
              ? "Listening…"
              : speech.notice && !typing
                ? "Voice playback unavailable"
                : "Voice call";
  const notice = failed
    ? "The connection dropped. Try once more or type a message."
    : capture.notice;
  const textMode = typing || micUnavailable;

  return (
    <dialog
      ref={dialog}
      className={`voice-call voice-call--${phase}${speech.speaking ? " is-speaking" : ""}`}
      aria-labelledby="voice-call-title"
      onCancel={(event) => {
        event.preventDefault();
        end();
      }}
    >
      <div className="voice-call__top">
        <span className="voice-call__encrypted">
          <Lock size={12} aria-hidden="true" />
          End-to-end encrypted
        </span>
      </div>
      <div className="voice-call__identity">
        <h2 id="voice-call-title" tabIndex={-1} ref={activeFocus}>
          Jirani
        </h2>
        <p role="status">
          {phase === "active" &&
          !processing &&
          !speech.speaking &&
          !(capture.listening && !typing)
            ? elapsedLabel(seconds)
            : status}
        </p>
        {phase === "active" &&
          (processing || speech.speaking || (capture.listening && !typing)) && (
            <time aria-label={`Call duration ${elapsedLabel(seconds)}`}>
              {elapsedLabel(seconds)}
            </time>
          )}
        <div className="voice-call__avatar">{avatar}</div>
      </div>
      {phase === "active" && (
        <div className="voice-call__conversation">
          {(reply || !capture.supported) && (
            <div className="call-transcript" aria-live="polite">
              {reply?.reply ?? ""}
            </div>
          )}
          {notice && (
            <p className="call-notice" role="status">
              {notice}
            </p>
          )}
          {textMode && (
            <form
              className="call-text"
              onSubmit={(event) => {
                event.preventDefault();
                const value = input.trim();
                if (!value) return;
                setInput("");
                void converse(() => onSay(value));
              }}
            >
              <input
                aria-label="Message in call"
                placeholder="Message"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                maxLength={800}
                autoComplete="off"
              />
              <button disabled={processing || !input.trim()}>Send</button>
            </form>
          )}
        </div>
      )}
      <div className="voice-call__controls">
        {phase === "ringing" ? (
          <>
            <button className="call-control hangup" onClick={end}>
              <span>
                <PhoneOff size={24} />
              </span>
              Decline
            </button>
            <button
              className="call-control answer"
              ref={initialFocus}
              onClick={accept}
            >
              <span>
                <Phone size={24} />
              </span>
              Accept
            </button>
          </>
        ) : (
          <div className="voice-call__dock">
            {phase === "active" && (
              <>
                {speech.supported && (
                  <button
                    className="call-control"
                    aria-pressed={speaker}
                    onClick={toggleSpeaker}
                  >
                    <span>
                      {speaker ? <Volume2 size={22} /> : <VolumeX size={22} />}
                    </span>
                    Speaker
                  </button>
                )}
                <button
                  className="call-control"
                  disabled={speech.speaking || processing}
                  aria-pressed={capture.listening}
                  onClick={() => {
                    if (capture.listening) capture.stop();
                    else void capture.request();
                  }}
                >
                  <span>
                    {capture.listening ? (
                      <Mic size={22} />
                    ) : (
                      <MicOff size={22} />
                    )}
                  </span>
                  {capture.listening ? "Mute" : "Unmute"}
                </button>
                <button
                  className="call-control"
                  aria-pressed={typing}
                  onClick={() => {
                    capture.stop();
                    setTyping(!typing);
                  }}
                >
                  <span>
                    <Keyboard size={22} />
                  </span>
                  Text
                </button>
              </>
            )}
            <button
              className="call-control hangup"
              ref={phase === "connecting" ? initialFocus : undefined}
              onClick={end}
            >
              <span>
                <PhoneOff size={22} />
              </span>
              End call
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
