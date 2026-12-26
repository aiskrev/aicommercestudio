# Total cost and care guide

Two aids next to the published prices and support plans. **Both are off by default** and exist in the web container only:

| Switch | What it shows |
| --- | --- |
| `TOTAL_COST_ENABLED` | The section `#total-cost` on `/bg/tseni` ↔ `/en/pricing`, and "Total for the project and its support" in the configurator result |
| `CARE_GUIDE_ENABLED` | The section `#care-guide` on `/bg/paketi` ↔ `/en/care-plans` |

The pages are made in advance and again at runtime at most once a minute, so a section that is on is in their HTML
(`lib/server-switches.tsx`); the browser also asks `/api/site-flags` (`lib/site-flags.ts`), which has the last word. While the
answer is missing, slow or wrong, the page stays as the server made it. Neither stores anything on the server or in the browser, and
neither puts a value into an address. Neither is an order: a quote is asked for with the usual form.

## Total cost

`lib/total-cost.ts` (pure). A component has a charge (once, monthly, yearly, by usage), a payee (us or another provider)
and an amount with its origin, or no amount.

* **Origins.** `published` = the starting price of `lib/prices.ts`, or the band the server returned for a configuration.
  `own` = an amount the visitor typed, marked as theirs. There is no third source. An own amount fills a gap and never
  replaces a published price.
* **Unknown is not zero.** A line without an amount is listed by name, and the title changes from "Total for N months" to
  "Known part for N months". Typing 0 is refused; a cost that does not apply is removed.
* **"From" stays "from".** A sum with at least one starting price is shown as a starting sum. Typical ranges are never
  added up.
* **Periods.** 12, 24 or 36 months. A started year is paid as a whole: 1200 once + 100 a month + 60 a year is 2460 for
  12 months.
* **Once.** Components that pay for the same thing are counted once and named: Commerce Care is the maintenance service,
  Automation Care the integration support service, and a store package includes payments
  (`configurator-model.json`: `included_features`).
* **Other providers.** Hosting, domain, platform and system licences, AI usage, payment and courier fees: the published
  list of what the prices do not include. We publish no amount for them, so they start unknown.
* **Needed or not.** Every line says it in words (`CostComponent.need`): required (the project, the domain, the hosting of a
  site), optional (additional services, support, conditions chosen in the configurator) or "depends on the solution" (the
  platform, system licences, AI usage, payment and courier fees, the hosting of a store: one platform includes it).
* **What is included.** The line of a package, a support plan or an AI level opens the published lists "included" and "not
  included" and links to the full description (`lib/total-cost-contents.ts`). The configurator result links to the package. The
  lists never change the sum.

`/bg/proektni-paketi` ↔ `/en/project-packages` links to the calculation while the switch is on.

The configurator result uses the review the server just computed, so it cannot show another price than the lines above
it. The chosen period and own amounts stay when a condition changes; the sum does not.

## Care guide

`lib/care-guide.ts`: fixed rules over closed answers. Only two answers are required, and "I don't know" is possible in
every question.

| Result | When |
| --- | --- |
| `care` + plan | Ongoing care for a website, a Shopify or WooCommerce store, an automation without AI, or an application on a server |
| `care` + Security & Performance Care | Ongoing care for a website or a store when the visitor wants **only** a periodic review of security and speed. The published plan contains no updates or fixes, so the result says so, and names the plan that has them when nobody is known to make them. Whoever wants both gets the plan for the website or the store with this one beside it |
| `ai_managed` + level | Ongoing care for an AI system. The level stays open while it is not known how critical the system is |
| `repair` | One problem: a separate task, never a monthly plan |
| `development` | Something new: a separate project |
| `none` | Another kind of system, another store platform, or a wish no plan includes (round-the-clock duty, guaranteed availability or response time, certification) |

What is included, excluded, paid separately and still to be clarified comes from the published content
(`lib/care-scopes.ts`: the plans, the care table and the levels of AI Managed Services). Response time is an open point of
every ongoing result, because it is agreed in the contract.

## Hand-over

Both offer their result to the project brief ([PROJECT_BRIEF.md](PROJECT_BRIEF.md)) as the tools `total_cost` and `care`
through `lib/total-cost-brief.ts` and `lib/care-brief.ts`: numbers and closed keys only. A missing price travels by name in
`unknown_items`; an amount of which nothing is known is left out. The care guide can bring its plan to the calculator
within the open page (`lib/total-cost-store.ts`, memory only; a language change starts again).

## Tests

`lib/total-cost.test.ts`, `lib/care-guide.test.ts` (a table and every combination of answers),
`components/pricing/total-cost.test.tsx`, `components/care/care-guide.test.tsx`,
`components/configurator/review-step.test.tsx`, `e2e/tests/total-cost-care.spec.ts` (commercial stack).
