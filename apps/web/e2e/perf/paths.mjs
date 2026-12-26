// The cost of the main visitor paths on a LOCAL or TEST stack: actions, typed fields, values typed twice, errors, data
// sent and the time of a controlled run. It describes the interface; it is not a conversion rate and not a user study.
// Usage (e2e container): E2E_BASE_URL=http://web.test:3000 PATHS_LABEL=after node perf/paths.mjs
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const LABEL = process.env.PATHS_LABEL ?? "now";
const RUNS = Number(process.env.PATHS_RUNS ?? 3);

const ROI = [
  ["Задачи на месец", "2000"], ["Средно време за задача", "12"], ["Пълна цена на час труд", "25"],
  ["Дял на автоматизираните задачи", "60"], ["Намаление на времето за автоматизирана задача", "70"],
  ["Време за човешки преглед", "2"], ["Дял на изключенията и преработката", "0"],
  ["Еднократни разходи за внедряване", "15000"], ["Месечни разходи за AI, API и инфраструктура", "300"],
  ["Месечни разходи за поддръжка", "200"],
];

/** Counts what a visitor does. `retyped` are values the site already knew when they had to be typed again. */
class Visitor {
  constructor(page) {
    this.page = page;
    this.cost = { actions: 0, fields: 0, retyped: 0, errors: 0, sentBytes: 0 };
  }
  async click(locator) {
    await locator.click();
    this.cost.actions += 1;
  }
  async type(locator, value, retyped = 0) {
    await locator.fill(value);
    this.cost.fields += 1;
    this.cost.retyped += retyped;
  }
  async choose(locator) {
    await locator.check({ force: true }); // some choices are drawn over their radio button
    this.cost.actions += 1;
  }
}

async function roi(visitor) {
  const { page } = visitor;
  for (const [label, value] of ROI) await visitor.type(page.getByLabel(label), value);
  await visitor.choose(page.getByRole("radio", { name: "12 месеца" }));
  await visitor.choose(page.getByRole("radio", { name: "50%" }));
  await page.getByTestId("roi-net-monthly").waitFor();
}

async function send(visitor, { message, retyped = 0, company = true }) {
  const { page } = visitor;
  const service = page.locator("#contact-service");
  if ((await service.inputValue()) === "") {
    await service.selectOption("automation");
    visitor.cost.actions += 1;
  }
  await visitor.type(page.locator("#contact-name"), "Тест Пътека");
  if (company) await visitor.type(page.locator("#contact-company"), "Тестова фирма");
  await visitor.type(page.locator("#contact-email"), `path-${Date.now()}@example.com`);
  await visitor.type(page.locator("#contact-message"), message, retyped);
  await visitor.choose(page.locator("#contact-privacy_acknowledged"));
  const request = page.waitForRequest((r) => /\/api\/public\/(leads|quotes)$/.test(r.url()));
  await visitor.click(page.locator("button[type=submit]"));
  visitor.cost.sentBytes = Buffer.byteLength((await request).postData() ?? "");
  await page.getByTestId("contact-success").waitFor({ timeout: 15000 });
}

const PATHS = {
  // From the homepage to the first figure of the calculator, through the menu.
  "home to calculator (menu)": async (visitor) => {
    const { page } = visitor;
    await page.goto(`${BASE}/bg`);
    await visitor.click(page.locator('a[href="/bg/instrumenti"]:visible').first());
    await visitor.click(page.locator('main a[href="/bg/instrumenti/roi-kalkulator"]:visible').first());
    await page.getByLabel("Задачи на месец").waitFor();
  },
  // The same through the quick choice by goal, where it exists.
  "home to calculator (goal)": async (visitor) => {
    const { page } = visitor;
    await page.goto(`${BASE}/bg`);
    const goal = page.getByTestId("goal-stop_manual_transfer");
    if ((await goal.count()) === 0) return false;
    await visitor.choose(goal);
    await visitor.click(page.getByTestId("goal-best"));
    await page.getByLabel("Задачи на месец").waitFor();
  },
  // The calculation reaches the team. Without the summary the visitor types every value again in the message.
  "calculator to enquiry with the figures": async (visitor) => {
    const { page } = visitor;
    await page.goto(`${BASE}/bg/instrumenti/roi-kalkulator`);
    await roi(visitor);
    const add = page.getByTestId("add-to-brief").getByRole("button").first();
    await page.waitForTimeout(500); // the switch of the summary is read after the page loads
    if ((await add.count()) > 0) {
      await visitor.click(add);
      await visitor.click(page.getByRole("link", { name: "Преглед на резюмето" }));
      await visitor.click(page.getByRole("link", { name: "Приложи към запитване" }));
      await page.getByTestId("contact-brief").waitFor();
      return send(visitor, { message: "Искаме консултация за тези изчисления." });
    }
    await page.goto(`${BASE}/bg/kontakti?usluga=automation`);
    visitor.cost.actions += 1;
    return send(visitor, { message: ROI.map(([label, value]) => `${label}: ${value}`).join("; "), retyped: ROI.length });
  },
  "short consultation": async (visitor) => {
    const { page } = visitor;
    await page.goto(`${BASE}/bg/kontakti?usluga=automation`);
    await page.locator("#contact-service").waitFor();
    await page.waitForTimeout(500);
    // The label says when the company may stay empty; an older form checks it only after the click.
    const optional = /по желание|незадължително/i.test(await page.locator(`label[for="contact-company"]`).innerText());
    return send(visitor, { message: "Искам консултация за автоматизация.", company: !optional });
  },
};

const browser = await chromium.launch();
const results = {};
for (const [name, run] of Object.entries(PATHS)) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "bg-BG" });
    const page = await context.newPage();
    const visitor = new Visitor(page);
    page.on("pageerror", () => (visitor.cost.errors += 1));
    const start = Date.now();
    const available = (await run(visitor)) !== false;
    runs.push(available ? { ...visitor.cost, ms: Date.now() - start } : null);
    await context.close();
  }
  if (runs.includes(null)) results[name] = "not available";
  else {
    const ms = runs.map((r) => r.ms).sort((a, b) => a - b);
    results[name] = { ...runs[0], ms: ms[Math.floor(ms.length / 2)], runs: ms };
  }
  console.log(name, JSON.stringify(results[name]));
}
await browser.close();
const out = path.join("perf-results", `paths-${LABEL}.json`);
fs.mkdirSync("perf-results", { recursive: true });
fs.writeFileSync(out, JSON.stringify({ label: LABEL, base: BASE, runs: RUNS, measuredAt: new Date().toISOString(), results }, null, 2));
