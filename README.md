# Jirani

Jirani is an open-source, nonprofit-oriented check-in companion. The public browser prototype opens one conversation with Jirani. It uses fictional details, supports scheduled browser check-ins, and suggests ways to connect with people.

[Open Jirani](https://jirani.pages.dev/)

![Jirani’s desktop conversation](docs/screenshots/desktop.png)

## Try the conversation

Type a fictional interest and a preference, then ask Jirani to recommend something. For example, mention photography and say you prefer a small group and free activities. Ask for a weekly plan or what Jirani remembers. Type “Can we schedule a check-in?” to choose a time in East Africa Time.

For a live demonstration, open the app with `?presenter=1` and use **Trigger check-in**. This rings only the current browser. Accept the call, use the microphone or **Text**, then end the call and look for the entry in chat. Use the conversation menu to open human support or reset the current session. Presenter inference access is separate and requires the private presenter code.

Scheduled calls run while the tab is open. The voice call transcribes speech through Jirani’s API, keeps no raw audio, and replies aloud; you can also type in the call. The AI companion is independent of WhatsApp. Jirani is for wellbeing check-ins and human-support signposting.

## Development

Use Node.js 24 or later.

```sh
npm ci
npx wrangler d1 migrations apply jirani-db --local
npm run build
npm run preview
```

Open [http://localhost:8788](http://localhost:8788). Use `npm run dev` for the Vite frontend without Pages Functions. Local development and CI can run with guided replies and no credentials.

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

## Deployment

The live app uses Cloudflare Pages and Pages Functions on branch `main`, with D1 for the catalogue, anonymous sessions and quota accounting. Run Wrangler from the repository root.

```sh
npx wrangler d1 migrations apply jirani-db --remote
npm run build
npx wrangler pages deploy dist --project-name jirani --branch main
```

For a separate installation, provision a Pages Direct Upload project and a D1 database, then update the top-level and production bindings in `wrangler.jsonc`. Configure server-only values as encrypted Pages secrets and supply their values via standard input. Use [.dev.vars.example](.dev.vars.example) for local configuration.

| Setting                                      | Purpose                                                                              |
| -------------------------------------------- | ------------------------------------------------------------------------------------ |
| `DB`                                         | Required D1 database binding                                                         |
| `OPENROUTER_API_KEY`                         | Server-only key for `openrouter/free`                                                |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Public site key and encrypted server secret for optional live inference verification |
| `PRESENTER_ACCESS_CODE`                      | Optional encrypted code for reserved inference capacity                              |
| `RATE_LIMIT_SECRET`                          | Optional encrypted HMAC key for expiring network rate limits                         |
| `AI`, `ENABLE_WORKERS_AI`                    | Optional Workers AI binding and explicit `true` switch                               |
| `DISABLE_LIVE_AI`                            | Set `true` to force guided responses                                                 |

Use the conversation menu’s **Enable live AI** for Turnstile verification. OpenRouter attempts require zero retention, denied provider data collection and a zero price. Production can provide labelled guided replies when no free endpoint qualifies. The optional Workers AI adapter requires confirmation of sufficient no-cost allocation. [OpenRouter free models](https://openrouter.ai/collections/free-models) · [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

## Privacy and support

The browser interprets typed text and speech locally into approved topics and synthetic preferences. The server receives those identifiers, rather than raw messages or transcripts. Raw text is visible in the current page and absent from browser storage. Approved summaries and safe generated replies can be restored during the two-hour session. Browser speech can involve a browser-operated service after consent.

[Architecture](docs/architecture.md) · [Security and reporting](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Apache 2.0 license](LICENSE)

Jirani uses Lucide icons and original wallpaper artwork. The photography link points to the [Photographers Association of Kenya](https://pak.co.ke/).
