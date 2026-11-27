# Architecture

React renders a single inbox, conversation and browser call screen. Responsive CSS presents the inbox and conversation side by side on desktop. Mobile navigation preserves the thread and its scroll position.

## Message flow

1. The user types or speaks freely. The browser runs a local safety screen and extracts allowlisted intents, topics and preferences for the profile and recommendation engine. Conversation text is sent to the same-origin API so the AI can reply to what was actually said.
2. The browser saves approved summaries, structured preferences, reply text and call entries to tab-scoped session storage for up to two hours. The check-in time can remain in the open tab after conversation expiry, until the visitor resets the session or closes the tab.
3. Normal supported intents go to the same-origin Pages Function. Scheduling and catalogue requests can be handled in the browser with the curated catalogue and shared ranking functions. Verified resource links come from catalogue data.
4. The Function validates scope and context, checks the anonymous session and quotas, and handles safeguarding before provider selection. The AI receives the conversation text (spoken words are transcribed server-side and the audio is discarded) with a bounded set of approved preferences. Guided replies remain available when no provider is eligible.

Mobile and desktop calls capture audio with MediaRecorder and voice-activity segmentation. Audio is transcribed server-side with a Workers AI speech model and discarded; replies are spoken with browser speech synthesis, with separate listening and speaking turns and a text fallback. Each call records its direction, timestamp, duration and disposition in chat.

## API

- `GET /api/health` checks that the catalogue is ready.
- `GET /api/config` exposes public verification configuration.
- `GET /api/catalogue` and `GET /api/support-resources` return curated entries.
- `POST /api/session` opens a short-lived scoped session using an optional Turnstile token or presenter code.
- `POST /api/check-in` accepts an approved intent and optional bounded context for the current session.
- `POST /api/session/reset` removes the current server session.

See [security](../SECURITY.md) for cookies, request limits, inference controls and privacy.
