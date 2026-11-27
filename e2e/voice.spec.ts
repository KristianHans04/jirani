import { expect, test, type Page } from "@playwright/test";
import type { CaptureFixture } from "../src/voice/useVoiceCapture";

type CaptureMode = "ready" | "denied";

declare global {
  interface Window {
    voiceTest: {
      finishSpeaking?: () => void;
    };
  }
}

function installCallFixtures({
  mode,
  synthesis,
}: {
  mode: CaptureMode;
  synthesis: boolean;
}) {
  const captureFixture: CaptureFixture = { mode, starts: 0 };
  window.voiceCaptureTest = captureFixture;
  window.voiceTest = {};

  class UtteranceFixture {
    onend: (() => void) | null = null;
  }
  const synthesisFixture = {
    getVoices: () => [],
    speak: (utterance: UtteranceFixture) => {
      window.voiceTest.finishSpeaking = () => utterance.onend?.();
    },
    cancel: () => {
      window.voiceTest.finishSpeaking = undefined;
    },
  };

  // Keep call playback deterministic without depending on headless OS voices.
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: synthesisFixture,
  });
  Object.defineProperty(window, "SpeechSynthesisUtterance", {
    configurable: true,
    value: synthesis ? UtteranceFixture : undefined,
  });
}

async function receive(
  page: Page,
  {
    mode = "ready",
    synthesis = false,
    mobile = false,
    transcript = "I tried photography.",
  }: {
    mode?: CaptureMode;
    synthesis?: boolean;
    mobile?: boolean;
    transcript?: string;
  } = {},
) {
  if (mobile) await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(installCallFixtures, { mode, synthesis });
  await page.route("**/api/transcribe", (route) =>
    route.fulfill({ json: { text: transcript } }),
  );
  await page.goto("/?presenter=1");
  await page
    .getByRole("button", { name: "Trigger check-in", exact: true })
    .click();
  const call = page.getByRole("dialog", { name: "Jirani" });
  await expect(call.getByText("Incoming voice call")).toBeVisible();
  await call.getByRole("button", { name: "Accept" }).click();
  // The microphone is requested immediately after answering.
  await expect
    .poll(() => page.evaluate(() => window.voiceCaptureTest?.starts ?? 0))
    .toBe(1);
  if (synthesis) {
    await expect
      .poll(() =>
        page.evaluate(
          () => typeof window.voiceTest.finishSpeaking === "function",
        ),
      )
      .toBe(true);
    await page.evaluate(() => window.voiceTest.finishSpeaking?.());
  }
  await expect(call.getByText(/^00:0\d$/)).toBeVisible();
  return call;
}

test("mobile call starts the microphone automatically and speaks to the AI", async ({
  page,
}) => {
  const call = await receive(page, { mobile: true, synthesis: true });
  const wire: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/check-in"))
      wire.push(request.postData() ?? "");
  });
  await page.evaluate(() => window.voiceCaptureTest?.emit?.());
  await expect(call.getByText("Speaking…")).toBeVisible();
  await expect(call.locator(".call-transcript")).toHaveText(/.{10,}/);
  expect(wire.length).toBe(1);
  const turn = JSON.parse(wire[0]);
  expect(turn.utterance).toBe("I tried photography.");
  expect(turn.intent).toBe("photo");
  expect(turn.history.length).toBeGreaterThanOrEqual(1);
  await expect(call.locator("time")).toHaveText(/^00:0[1-9]$/);
  await call.getByRole("button", { name: "End call" }).click();
  await page.getByRole("button", { name: /Jirani Voice call/ }).click();
  await expect(page.locator(".call-record")).toHaveText(
    /Voice call[1-9]\d* sec/,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
});

test("the call keeps listening while Jirani is quiet and pauses while speaking", async ({
  page,
}) => {
  const call = await receive(page, { synthesis: true });
  const mic = call.getByRole("button", { name: /Mute|Unmute/ });
  await expect(mic).toHaveAccessibleName("Mute");
  await page.evaluate(() => window.voiceCaptureTest?.emit?.());
  await expect(call.getByText("Speaking…")).toBeVisible();
  await expect(mic).toBeDisabled();
  await page.evaluate(() => window.voiceTest.finishSpeaking?.());
  await expect(mic).toBeEnabled();
  await expect(mic).toHaveAccessibleName("Mute");
  await call.getByRole("button", { name: "End call" }).click();
});

test("microphone denial falls back to in-call text without losing the conversation", async ({
  page,
}) => {
  const call = await receive(page, {
    mode: "denied",
    transcript: "I tried photography.",
  });
  await expect(call.getByText(/Microphone access was denied/)).toBeVisible();
  const input = call.getByRole("textbox", { name: "Message in call" });
  await expect(input).toBeVisible();
  await input.fill("I tried photography.");
  await call.getByRole("button", { name: "Send" }).click();
  await expect(call.locator(".call-transcript")).toHaveText(/.{10,}/);
  await call.getByRole("button", { name: "End call" }).click();
});

test("declined calls appear in chat", async ({ page }) => {
  await page.goto("/?presenter=1");
  await page
    .getByRole("button", { name: "Trigger check-in", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Jirani" })
    .getByRole("button", { name: "Decline" })
    .click();
  await expect(page.locator(".call-record")).toHaveText("Declined voice call");
});

test("an urgent spoken intent ends the call and opens human support", async ({
  page,
}) => {
  const call = await receive(page, {
    transcript: "I don’t feel safe right now.",
  });
  await page.evaluate(() => window.voiceCaptureTest?.emit?.());
  await expect(call).toBeHidden();
  await expect(
    page.getByRole("dialog", { name: "Human support" }),
  ).toBeVisible();
});
