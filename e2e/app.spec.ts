import { expect, test, type Page } from "@playwright/test";

async function send(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Message", exact: true }).fill(text);
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Use microphone" }),
  ).toBeVisible();
  await expect(page.getByText("Typing…", { exact: true })).toHaveCount(0);
}

test("single clean chat, bounded API input, memory and in-chat recommendation", async ({
  page,
}) => {
  const errors: string[] = [];
  const calls: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => {
    if (entry.type() === "error") errors.push(entry.text());
  });
  page.on("request", (request) => {
    if (request.url().endsWith("/api/check-in"))
      calls.push(request.postData() ?? "");
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Trigger check-in" }),
  ).toHaveCount(0);
  await expect(page.locator(".contact")).toHaveCount(1);
  await expect(page.locator(".bubble")).toHaveCount(1);
  await expect(page.locator(".bubble")).toHaveText(/Hey, I’m Jirani/);
  await send(page, "I miss having people around since my friends graduated.");
  await send(page, "I used to enjoy photography with my friends.");
  await send(page, "I prefer a small group and free activities.");
  await send(page, "Could you recommend anything?");
  await expect(
    page.getByRole("link", { name: /Photographers Association of Kenya/ }),
  ).toHaveAttribute("href", "https://pak.co.ke/");
  await expect(
    page
      .getByRole("region", { name: "Conversation with Jirani" })
      .getByText(/photo walk with a friend or two/),
  ).toBeVisible();
  await send(page, "What do you remember?");
  await expect(
    page
      .getByRole("region", { name: "Conversation with Jirani" })
      .getByText(/prefer smaller groups. You’d prefer free options/),
  ).toBeVisible();
  await send(page, "I’d prefer to do activities on my own.");
  await send(page, "Could you suggest another option?");
  await expect(page.locator(".message-row.in").last()).toHaveText(
    /take three photos on your own/,
  );
  expect(calls.length).toBeGreaterThanOrEqual(3);
  expect(calls.map((content) => JSON.parse(content).scenarioId)).toEqual(
    calls.map(() => "conversation"),
  );
  expect(calls.join()).toContain("since my friends graduated");
  expect(errors).toEqual([]);
});

test("mobile inbox, chat, scheduling, safe-area composer and browser back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Messages" })).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Message", exact: true }),
  ).toBeHidden();
  await page.getByRole("button", { name: /Jirani Hey/ }).click();
  await expect(page.getByRole("heading", { name: "Messages" })).toBeHidden();
  await send(page, "When can we schedule a check-in?");
  await expect(
    page
      .getByRole("region", { name: "Conversation with Jirani" })
      .getByText(/What time would work/),
  ).toBeVisible();
  await send(page, "7:15 pm");
  await expect(
    page
      .getByRole("region", { name: "Conversation with Jirani" })
      .getByText(/19:15 East Africa Time/),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 530 });
  await expect(
    page.getByRole("textbox", { name: "Message", exact: true }),
  ).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByRole("button", { name: "Back to conversations" }).click();
  await expect(page.getByRole("heading", { name: "Messages" })).toBeVisible();
  await page.getByRole("button", { name: /Jirani I’ll check in/ }).click();
  await page.reload();
  await expect(
    page
      .getByRole("region", { name: "Conversation with Jirani" })
      .getByText(/19:15 East Africa Time/),
  ).toBeVisible();
});

test("serious distress opens support, and reset and separate visitors start clean", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("I don’t feel safe right now.");
  await page.getByRole("button", { name: "Send message" }).click();
  const support = page.getByRole("dialog", { name: "Human support" });
  await expect(support).toBeVisible();
  await expect(
    support.getByRole("link", { name: "999", exact: true }),
  ).toHaveAttribute("href", "tel:999");
  await support.getByRole("button", { name: "Close dialog" }).click();
  await expect(
    page.getByRole("button", { name: "Human support resources" }),
  ).toBeVisible();
  const other = await browser.newPage();
  await other.goto("/");
  await expect(other.locator(".bubble")).toHaveCount(1);
  await other.close();
  await page.locator("summary[aria-label='Conversation options']").click();
  await page
    .getByRole("button", { name: "Reset conversation", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Reset", exact: true })
    .click();
  await expect(page.locator(".bubble")).toHaveCount(1);
  await expect(
    page.getByRole("textbox", { name: "Message", exact: true }),
  ).toBeVisible();
});

test("unrecognised free text becomes a conversational turn on the wire", async ({
  page,
}) => {
  const input = "unrecognised-private-placeholder@example.test";
  const turn = page.waitForRequest("/api/check-in", { timeout: 5_000 });
  await page.goto("/");
  await send(page, input);
  const request = await turn;
  expect(request.postData() ?? "").toContain(input);
  await expect(
    page
      .getByRole("region", { name: "Conversation with Jirani" })
      .getByText(input, { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".message-row.in").last()).toHaveText(/.{10,}/);
});

test("the selected East Africa check-in time rings without the presenter control", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-27T16:14:00Z") });
  await page.goto("/");
  await send(page, "Call me at 19:15");
  await page.clock.fastForward(61_000);
  const call = page.getByRole("dialog", { name: "Jirani" });
  await expect(call.getByText("Incoming voice call")).toBeVisible();
  await call.getByRole("button", { name: "Decline" }).click();
  await expect(page.locator(".call-record")).toHaveText("Declined voice call");
});
