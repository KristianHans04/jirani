import { useEffect, useRef, useState } from "react";
import { CircleHelp, MessageCircle, PhoneIncoming, Search } from "lucide-react";
import { supportResources } from "./domain/support";
import { Chat, preview } from "./ui/Chat";
import { Brand, Dialog, IconButton, clock } from "./ui/primitives";
import { Turnstile } from "./ui/Turnstile";
import { useDemo } from "./useDemo";
import { prepareCallAudio } from "./voice/ringtone";
import { useCheckInSchedule } from "./voice/useCheckInSchedule";
import { VoiceCall, type VoiceCallResult } from "./voice/VoiceCall";

const dummyChats = [
  {
    name: "Brian",
    avatar: "/avatars/brian.jpg",
    preview: "Are we still on for the photo walk on Saturday?",
    time: "13:42",
    unread: 2,
  },
  {
    name: "Mitchelle",
    avatar: "/avatars/mitchelle.jpg",
    preview: "Haha yes! Just got back to Westlands.",
    time: "12:18",
    unread: 0,
  },
  {
    name: "Amina",
    avatar: "/avatars/amina.jpg",
    preview: "Sent you the notes from the study group.",
    time: "10:05",
    unread: 0,
  },
  {
    name: "Kevin",
    avatar: "/avatars/kevin.jpg",
    preview: "Let me know once you're free this evening",
    time: "Yesterday",
    unread: 0,
  },
  {
    name: "Wanjiku",
    avatar: "/avatars/wanjiku.jpg",
    preview: "See you at the community garden!",
    time: "Yesterday",
    unread: 1,
  },
  {
    name: "Faith",
    avatar: "/avatars/faith.jpg",
    preview: "Sawa, see you at 4.",
    time: "11:47",
    unread: 1,
  },
  {
    name: "Samuel",
    avatar: "/avatars/samuel.jpg",
    preview: "Thanks for the notes, I owe you one.",
    time: "10:23",
    unread: 0,
  },
  {
    name: "Njeri",
    avatar: "/avatars/njeri.jpg",
    preview: "The photos came out so well!",
    time: "09:58",
    unread: 0,
  },
  {
    name: "Baraka",
    avatar: "/avatars/baraka.jpg",
    preview: "See you at the game on Sunday.",
    time: "Yesterday",
    unread: 2,
  },
] as const;

type Modal = "support" | "privacy" | "reset" | "ai" | "presenter";
const titles: Record<Modal, string> = {
  support: "Human support",
  privacy: "About Jirani",
  reset: "Reset conversation?",
  ai: "Enable live AI",
  presenter: "Presenter access",
};

export function App() {
  const {
    data,
    busy,
    siteKey,
    send,
    sendVoice,
    openCall,
    verify,
    recordCall,
    reset,
  } = useDemo();
  const [open, setOpen] = useState(() => history.state?.conversation === true);
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<Modal | null>(null);
  const [call, setCall] = useState<VoiceCallResult["direction"] | null>(null);
  const [verification, setVerification] = useState("");
  const [unread, setUnread] = useState(0);
  const inboxSearch = useRef<HTMLInputElement>(null);
  const supportPending = useRef(false);
  const presenter =
    new URLSearchParams(window.location.search).get("presenter") === "1";
  const last = data.messages.at(-1)!;

  useEffect(() => {
    const onPop = () => setOpen(history.state?.conversation === true);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () =>
      document.documentElement.style.setProperty(
        "--visible-height",
        `${viewport.height}px`,
      );
    update();
    viewport.addEventListener("resize", update);
    return () => {
      viewport.removeEventListener("resize", update);
      document.documentElement.style.removeProperty("--visible-height");
    };
  }, []);
  function openChat() {
    prepareCallAudio();
    if (!history.state?.conversation)
      history.pushState({ conversation: true }, "");
    setOpen(true);
    setUnread(0);
  }
  const ring = () => {
    if (!modal && !data.profile.safetyActive)
      setCall((active) => active ?? "incoming");
  };
  useCheckInSchedule({
    time: data.checkInTime ?? "19:00",
    enabled: !!data.checkInTime && !data.profile.safetyActive,
    onRing: ring,
  });

  async function runTurn(
    action: () => ReturnType<typeof send>,
    inCall = false,
  ) {
    if (!inCall) prepareCallAudio();
    const result = await action();
    if (result?.safety) {
      if (inCall) supportPending.current = true;
      else setModal("support");
    }
    return result;
  }
  function finishCall(result: VoiceCallResult) {
    setCall(null);
    recordCall(result);
    if (!open && result.direction === "incoming")
      setUnread((count) => count + 1);
    if (supportPending.current) {
      supportPending.current = false;
      setModal("support");
    }
  }
  function show(next: Modal) {
    setVerification("");
    setModal(next);
  }
  function enable(proof: Parameters<typeof verify>[0]) {
    setVerification("Verifying…");
    void verify(proof).then((passed) =>
      setVerification(
        passed
          ? "Verified. Live replies depend on provider availability."
          : "Verification was unsuccessful. Guided replies are available.",
      ),
    );
  }

  return (
    <div className={`messenger${open ? " is-open" : ""}`}>
      <nav className="inbox-rail" aria-label="Inbox controls">
        <IconButton
          label="Focus conversation list"
          className="selected"
          onClick={() => inboxSearch.current?.focus()}
        >
          <MessageCircle size={22} />
        </IconButton>
        <IconButton label="About Jirani" onClick={() => show("privacy")}>
          <CircleHelp size={21} />
        </IconButton>
      </nav>
      <aside className="inbox" aria-label="Conversation list">
        <header>
          <h2>Messages</h2>
          {presenter && (
            <IconButton
              label="Trigger check-in"
              disabled={!!call || data.profile.safetyActive}
              onClick={() => {
                prepareCallAudio();
                ring();
              }}
            >
              <PhoneIncoming size={21} />
            </IconButton>
          )}
        </header>
        <label className="inbox-search">
          <Search size={18} />
          <input
            ref={inboxSearch}
            aria-label="Search conversations"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search conversations"
          />
        </label>
        <div className="inbox-list">
          {"jirani".includes(query.trim().toLowerCase()) ? (
            <button className="contact" onClick={openChat}>
              <Brand />
              <span className="contact-content">
                <strong>Jirani</strong>
                <span>{preview(last)}</span>
              </span>
              <span className="contact-meta">
                <time dateTime={last.time}>{clock(last.time)}</time>
                {unread > 0 && (
                  <span aria-label={unread + " unread calls"}>{unread}</span>
                )}
              </span>
            </button>
          ) : null}
          {dummyChats
            .filter((chat) =>
              chat.name.toLowerCase().includes(query.trim().toLowerCase()),
            )
            .map((chat) => (
              <div
                key={chat.name}
                className="contact-dummy"
                aria-disabled="true"
              >
                <img
                  className="brand-avatar"
                  src={chat.avatar}
                  alt={chat.name}
                  loading="lazy"
                />
                <span className="contact-content">
                  <strong>{chat.name}</strong>
                  <span>{chat.preview}</span>
                </span>
                <span className="contact-meta">
                  <time>{chat.time}</time>
                  {chat.unread > 0 && <span>{chat.unread}</span>}
                </span>
              </div>
            ))}
          {!"jirani".includes(query.trim().toLowerCase()) &&
            !dummyChats.some((chat) =>
              chat.name.toLowerCase().includes(query.trim().toLowerCase()),
            ) && <p className="no-matches">No conversations found.</p>}
        </div>
        <footer>
          <p>© 2026 Jirani. All rights reserved.</p>
        </footer>
      </aside>
      <Chat
        key={data.expires}
        open={open || window.matchMedia("(min-width: 651px)").matches}
        messages={data.messages}
        busy={busy}
        blocked={data.profile.safetyActive}
        paused={!!call || !!modal}
        send={(phrase) => {
          void runTurn(() => send(phrase));
        }}
        sendVoice={(audio) => {
          void runTurn(() => sendVoice(audio));
        }}
        onBack={() => history.back()}
        onSupport={() => show("support")}
        onCall={() => {
          prepareCallAudio();
          setCall("outgoing");
        }}
        actions={
          <>
            <button onClick={() => show("support")}>Human support</button>
            {siteKey && (
              <button
                disabled={busy || data.profile.safetyActive}
                onClick={() => show("ai")}
              >
                Enable live AI
              </button>
            )}
            {presenter && (
              <>
                <button
                  disabled={data.profile.safetyActive}
                  onClick={() => {
                    prepareCallAudio();
                    ring();
                  }}
                >
                  Trigger check-in
                </button>
                <button disabled={busy} onClick={() => show("presenter")}>
                  Presenter access
                </button>
              </>
            )}
            <button onClick={() => show("privacy")}>About Jirani</button>
            <button onClick={() => show("reset")}>Reset conversation</button>
          </>
        }
      />
      {modal && (
        <Dialog title={titles[modal]} onClose={() => setModal(null)}>
          {modal === "privacy" && (
            <p>
              Jirani is an independent, nonclinical AI companion. Only approved
              topics and preferences are sent to Jirani’s API. Browser speech
              recognition may use a speech provider with your consent. Scheduled
              calls run while this tab is open.
            </p>
          )}
          {modal === "support" && (
            <div className="support-list">
              {supportResources.map((resource) => (
                <section key={resource.id}>
                  <h3>{resource.name}</h3>
                  <p>{resource.description}</p>
                  {resource.phones?.map((phone, index) => (
                    <a
                      key={phone}
                      href={resource.phoneLinks?.[index] ?? "tel:" + phone}
                    >
                      {phone}
                    </a>
                  ))}
                  {resource.url && (
                    <a href={resource.url} target="_blank" rel="noreferrer">
                      Official resource
                    </a>
                  )}
                </section>
              ))}
            </div>
          )}
          {modal === "reset" && (
            <>
              <p>Clear this tab’s messages and check-in time?</p>
              <button
                className="dialog-action"
                onClick={() => {
                  void reset();
                  setUnread(0);
                  setModal(null);
                }}
              >
                Reset
              </button>
            </>
          )}
          {modal === "ai" && siteKey && (
            <>
              <p>
                Cloudflare verifies eligibility for live inference. Guided
                replies are available during verification.
              </p>
              <Turnstile
                siteKey={siteKey}
                onToken={(challengeToken) => enable({ challengeToken })}
                onError={() => setVerification("Verification is unavailable.")}
              />
            </>
          )}
          {modal === "presenter" && (
            <form
              className="presenter-form"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const code = new FormData(form).get("code");
                if (typeof code === "string")
                  enable({ presenterCode: code.trim() });
                form.reset();
              }}
            >
              <label>
                Presenter code{" "}
                <input
                  name="code"
                  type="password"
                  minLength={36}
                  maxLength={128}
                  autoComplete="off"
                  required
                />
              </label>
              <button className="dialog-action">Verify</button>
            </form>
          )}
          {!!verification && <p role="status">{verification}</p>}
        </Dialog>
      )}
      {call && (
        <VoiceCall
          mode={call}
          avatar={<Brand />}
          onOpen={() => runTurn(openCall, true)}
          onSpeak={(audio) => runTurn(() => sendVoice(audio), true)}
          onSay={(phrase) => runTurn(() => send(phrase), true)}
          onClose={finishCall}
        />
      )}
    </div>
  );
}
