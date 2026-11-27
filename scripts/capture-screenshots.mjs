import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

const base = process.env.JIRANI_URL ?? "http://127.0.0.1:8788";
const out = "docs/screenshots";

const conversation = [
  "I miss having people around since my friends graduated.",
  "I used to enjoy photography with my friends.",
  "Could you recommend anything?",
];

async function readyPage(viewport) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.voiceCaptureTest = { mode: "ready", starts: 0 };
  });
  return { browser, page };
}

async function chat(page, lines = conversation) {
  await page.goto(base + "/");
  await page.getByRole("button", { name: /Jirani Hey/ }).click();
  for (const line of lines) {
    await page
      .getByRole("textbox", { name: "Message", exact: true })
      .fill(line);
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    await page
      .getByText("Typing…", { exact: true })
      .waitFor({ state: "hidden" });
  }
}

async function call(page) {
  await page.goto(base + "/?presenter=1");
  await page
    .getByRole("button", { name: "Trigger check-in", exact: true })
    .click();
  await page.getByRole("dialog", { name: "Jirani" }).waitFor();
}

async function shoot(name, viewport, run) {
  const { browser, page } = await readyPage(viewport);
  await run(page);
  await page.screenshot({ path: `${out}/${name}.png` });
  await browser.close();
  console.log("captured", name);
}

await mkdir(out, { recursive: true });

await shoot("desktop", { width: 1440, height: 900 }, chat);
await shoot("desktop-wide", { width: 1920, height: 1080 }, chat);
await shoot("mobile", { width: 390, height: 844 }, (page) =>
  chat(page, conversation.slice(0, 2)),
);
await shoot("mobile-small", { width: 360, height: 800 }, (page) =>
  chat(page, conversation.slice(0, 2)),
);
await shoot("incoming-call", { width: 1440, height: 900 }, call);
await shoot("mobile-incoming", { width: 390, height: 844 }, call);
await shoot("active-call", { width: 1440, height: 900 }, async (page) => {
  await call(page);
  await page.getByRole("button", { name: "Accept" }).click();
  await page.locator(".call-transcript").waitFor();
});
await shoot("mobile-active", { width: 390, height: 844 }, async (page) => {
  await call(page);
  await page.getByRole("button", { name: "Accept" }).click();
  await page.locator(".call-transcript").waitFor();
});
