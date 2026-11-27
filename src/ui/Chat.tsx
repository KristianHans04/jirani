import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  CheckCheck,
  Link2,
  Mic,
  MoreVertical,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Search,
  Send,
  X,
} from "lucide-react";
import type { ChatMessage } from "../useDemo";
import { useVoiceCapture } from "../voice/useVoiceCapture";
import { Brand, IconButton, clock } from "./primitives";

export const preview = (item: ChatMessage) =>
  item.kind === "text" ? item.text : callLabel(item.call.status);
function callLabel(
  status: Extract<ChatMessage, { kind: "call" }>["call"]["status"],
) {
  switch (status) {
    case "missed":
      return "Missed voice call";
    case "declined":
      return "Declined voice call";
    case "cancelled":
      return "Cancelled voice call";
    default:
      return "Voice call";
  }
}
function duration(seconds: number) {
  return seconds < 60
    ? `${seconds} sec`
    : `${Math.floor(seconds / 60)} min ${seconds % 60} sec`;
}
const day = new Intl.DateTimeFormat("en-KE", {
  dateStyle: "medium",
  timeZone: "Africa/Nairobi",
});
const dayLabel = (time: string) =>
  day.format(new Date(time)) === day.format(new Date())
    ? "Today"
    : day.format(new Date(time));

export function Chat({
  open,
  messages,
  send,
  sendVoice,
  busy,
  blocked,
  paused,
  onBack,
  onCall,
  onSupport,
  actions,
}: {
  open: boolean;
  messages: ChatMessage[];
  send: (phrase: string) => void;
  sendVoice: (audio: Blob) => void;
  busy: boolean;
  blocked: boolean;
  paused: boolean;
  onBack: () => void;
  onCall: () => void;
  onSupport: () => void;
  actions: ReactNode;
}) {
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState("");
  const [atBottom, setAtBottom] = useState(true);
  const scroll = useRef<HTMLDivElement>(null);
  const stayAtBottom = useRef(true);
  const draftInput = useRef<HTMLTextAreaElement>(null);
  const mic = useVoiceCapture({
    enabled: open && !blocked && !busy && !paused,
    onUtterance: (audio) => {
      mic.stop();
      stayAtBottom.current = true;
      sendVoice(audio);
    },
  });

  useLayoutEffect(() => {
    if (open && scroll.current && stayAtBottom.current && !query)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [open, messages, busy, query]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      if (stayAtBottom.current && scroll.current)
        scroll.current.scrollTop = scroll.current.scrollHeight;
    };
    viewport.addEventListener("resize", update);
    return () => viewport.removeEventListener("resize", update);
  }, []);

  function submit() {
    if (busy || !draft.trim() || blocked) return;
    mic.stop();
    stayAtBottom.current = true;
    setDraft("");
    draftInput.current?.focus({ preventScroll: true });
    send(draft);
  }

  const visible = messages.filter((item) =>
    preview(item).toLowerCase().includes(query.toLowerCase().trim()),
  );

  return (
    <section className="chat" aria-label="Conversation with Jirani">
      <header className="chat-header">
        <IconButton
          className="back"
          onClick={onBack}
          label="Back to conversations"
        >
          <ArrowLeft />
        </IconButton>
        <Brand />
        <div className="chat-name">
          <h1>Jirani</h1>
          <p>AI companion</p>
        </div>
        <IconButton
          onClick={onCall}
          disabled={blocked || busy}
          label="Voice call"
        >
          <Phone />
        </IconButton>
        <IconButton
          className="chat-search-button"
          onClick={() => {
            setSearch(!search);
            setQuery("");
          }}
          label="Search messages"
          aria-expanded={search}
        >
          <Search />
        </IconButton>
        <details className="overflow">
          <summary
            aria-label="Conversation options"
            title="Conversation options"
          >
            <MoreVertical />
          </summary>
          <div
            className="menu"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("button"))
                event.currentTarget.closest("details")?.removeAttribute("open");
            }}
          >
            <button
              onClick={() => {
                setSearch(true);
                setQuery("");
              }}
            >
              Search messages
            </button>
            {actions}
          </div>
        </details>
      </header>
      {search && (
        <div className="find">
          <Search size={18} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search within chat"
            placeholder="Search messages"
          />
          <IconButton
            onClick={() => {
              setSearch(false);
              setQuery("");
            }}
            label="Close search"
          >
            <X />
          </IconButton>
        </div>
      )}
      <div className="chat-body">
        <div
          className="messages"
          ref={scroll}
          onScroll={(event) => {
            const panel = event.currentTarget;
            stayAtBottom.current =
              panel.scrollHeight - panel.clientHeight - panel.scrollTop < 52;
            setAtBottom(stayAtBottom.current);
          }}
          aria-label="Messages"
        >
          {visible.map((item, index) => {
            const label = dayLabel(item.time);
            const previous = visible[index - 1];
            const dayBreak = !previous || label !== dayLabel(previous.time);
            const outgoing =
              item.kind === "text"
                ? item.from === "user"
                : item.call.direction === "outgoing";
            const startsGroup =
              dayBreak ||
              previous.kind !== item.kind ||
              (previous.kind === "text" &&
                item.kind === "text" &&
                previous.from !== item.from);
            const callIcon =
              item.kind === "call" &&
              (item.call.status !== "completed"
                ? PhoneMissed
                : outgoing
                  ? PhoneOutgoing
                  : PhoneIncoming);
            const CallIcon = callIcon || Phone;
            return (
              <div key={item.id}>
                {dayBreak && (
                  <div className="date-divider">
                    <time>{label}</time>
                  </div>
                )}
                <div
                  className={`message-row ${outgoing ? "out" : "in"}${startsGroup ? " first" : ""}`}
                >
                  <div
                    className={`bubble ${item.kind === "call" ? "call-bubble" : ""}`}
                  >
                    {item.kind === "call" ? (
                      <div className="call-record">
                        <CallIcon size={18} />
                        <div>
                          <strong>{callLabel(item.call.status)}</strong>
                          {item.call.status === "completed" && (
                            <span>{duration(item.call.duration)}</span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <>
                        <p>{item.text}</p>
                        {item.link && (
                          <a
                            className="link-preview"
                            href={item.link.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <Link2 size={17} />
                            <span>
                              <strong>{item.link.title}</strong>
                              <small>{new URL(item.link.url).hostname}</small>
                            </span>
                          </a>
                        )}
                      </>
                    )}
                    <span className="message-meta">
                      {item.kind === "text" &&
                        (item.source === "openrouter" ||
                          item.source === "workers-ai") && (
                          <span title="AI response">AI</span>
                        )}
                      <time dateTime={item.time}>{clock(item.time)}</time>
                      {outgoing && item.kind === "text" && (
                        <CheckCheck size={15} aria-label="Sent" />
                      )}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
          {query && !visible.length && (
            <p className="no-matches">No matching messages.</p>
          )}
          {busy && (
            <div className="message-row in">
              <div className="bubble typing" role="status">
                Typing…
              </div>
            </div>
          )}
        </div>
        {!atBottom && !query && (
          <IconButton
            className="jump"
            label="Jump to latest message"
            onClick={() => {
              if (scroll.current)
                scroll.current.scrollTop = scroll.current.scrollHeight;
            }}
          >
            <ArrowDown />
          </IconButton>
        )}
      </div>
      <footer className="composer-area">
        {blocked ? (
          <div className="composer-notice">
            <button onClick={onSupport}>Human support resources</button>
          </div>
        ) : (
          <>
            {mic.notice && (
              <p className="composer-notice" role="status">
                {mic.notice}
              </p>
            )}
            <form
              className="composer"
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <textarea
                ref={draftInput}
                rows={1}
                maxLength={800}
                aria-label="Message"
                placeholder="Message"
                autoComplete="off"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    submit();
                  }
                }}
              />
              {draft.trim() ? (
                <button
                  className="composer-action send"
                  aria-label="Send message"
                  disabled={busy}
                >
                  <Send size={19} />
                </button>
              ) : (
                <IconButton
                  className="composer-action"
                  label={mic.listening ? "Stop microphone" : "Use microphone"}
                  disabled={!mic.supported || busy}
                  onClick={() => {
                    if (mic.listening) mic.stop();
                    else void mic.request();
                  }}
                >
                  <Mic size={21} />
                </IconButton>
              )}
            </form>
          </>
        )}
      </footer>
    </section>
  );
}
