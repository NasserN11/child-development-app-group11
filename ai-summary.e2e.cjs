// Run against the isolated demo database in mock mode. See docs/M8-demo.md.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined });
  const base = process.env.M8_TEST_URL || "http://localhost:5173";
  try {
    async function signIn(email) {
      const page = await browser.newPage();
      await page.goto(base + "/login");
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password").fill("password123");
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("button", { name: "Sign out" }).waitFor();
      return page;
    }
    async function show(page) {
      await page.getByRole("link", { name: "AI summary" }).click();
      await page.getByRole("button", { name: "Generate summary" }).click();
      const summary = page.getByRole("article", { name: "Weekly AI summary" });
      await summary.getByText("AI-generated", { exact: true }).waitFor();
      await summary.getByText("Demo mode").waitFor();
      await summary.getByText("This AI-generated summary is informational", { exact: false }).waitFor();
      return summary;
    }
    async function checkSources(page, summary) {
      await summary.getByRole("link", { name: "Reading practice" }).click();
      await page.waitForURL(/\/schedule\?childId=4&source=\d+&weekStart=\d{4}-\d{2}-\d{2}$/);
      await page.locator("article.schedule-event:focus").getByRole("heading", { name: "Reading practice" }).waitFor();
      const rerendered = await show(page);
      await rerendered.getByRole("link", { name: "Read for 20 minutes" }).click();
      await page.waitForURL(/\/tasks\?childId=4&source=\d+$/);
      await page.getByRole("row").filter({ hasText: "Read for 20 minutes" }).and(page.locator(":focus")).waitFor();
    }

    const parent = await signIn("parent@example.com");
    const parentSummary = await show(parent);
    await parentSummary.getByText(/Demo estimate only/).waitFor();
    await parentSummary.getByRole("heading", { name: "Your weekly overview" }).waitFor();
    await parentSummary.getByRole("button", { name: "Helpful" }).click();
    await parentSummary.getByText("Feedback saved.", { exact: true }).waitFor();
    await checkSources(parent, parentSummary);
    await show(parent);
    await parent.getByRole("button", { name: "Next week" }).click();
    assert.equal(await parentSummary.count(), 0);
    await parent.getByRole("button", { name: "Generate summary" }).click();
    await parentSummary.getByText("No source records for this week.").waitFor();
    assert.equal(await parentSummary.getByText(/Demo estimate only/).count(), 0);

    const specialist = await signIn("specialist1@example.com");
    const specialistSummary = await show(specialist);
    await specialistSummary.getByText(/Demo estimate only/).waitFor();
    await specialistSummary.getByRole("heading", { name: "Weekly development activity" }).waitFor();
    await specialistSummary.getByRole("button", { name: "Incorrect" }).click();
    await specialistSummary.getByText("Feedback saved.", { exact: true }).waitFor();
    await checkSources(specialist, specialistSummary);

    const child = await signIn("child@example.com");
    assert.equal(await child.getByRole("link", { name: "AI summary" }).count(), 0);
    await child.goto(base + "/ai-summary");
    await child.waitForURL(base + "/");
    const denied = await child.evaluate(async () => {
      const token = localStorage.getItem("token");
      const response = await fetch("/api/children/4/ai-summary", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ weekStart: "2026-12-07" }),
      });
      return response.status;
    });
    assert.equal(denied, 403);
    console.log("M8 browser acceptance: parent, specialist, child, sources, next week and feedback passed.");
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
