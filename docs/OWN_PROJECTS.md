# Own projects (`/bg/proekti`, `/en/case-studies`)

Stories about projects the studio built for itself. They are labelled "own product" or "technical demonstration" and never
"client". Client projects keep their own rules in `content/<locale>/editorial.ts` (consent, verification); none is
published. The reference scenarios (`/bg/referentni-stsenarii`) stay what they are: labelled examples.

**Off by default:** `OWN_PROJECTS_ENABLED` (a part of the website; the API only lists it in the control panel). While off, the list and the stories answer 404, nothing links to them
and the sitemap does not have them. Switching it on publishes the stories and is a decision of the owner.

## Rules for a story

`problems()` in `lib/own-projects.ts` decides. A story is shown only when its status is `published`, nothing is left in
`missing`, and it has:

* text in Bulgarian and English: problem, constraints, possible solutions, what was built, why, how to check, what is not
  there yet;
* a public address as proof for every built part;
* a date, a method and a public source for every number;
* a desktop and a mobile screenshot with a description in both languages.

`publishedProjects()` is the only source for the pages, the structured data and the sitemap, so a draft cannot reach them.
No client component may import the stories (test), because a draft would then be in the browser code.

## Stories

| Story | State | Notes |
| --- | --- | --- |
| The studio's website and app | complete, waits for the switch | Counted on 2026-12-25 on the public pages: 266 addresses in the sitemap (133 per language), 15 tools, 8 interactive simulations, Android app 0.1.1. |
| „Модерна кухня“ | draft | A separate project. The domain is not stated in this repository, so nothing about it has been checked. |

Missing for „Модерна кухня“: the public domain confirmed by the owner, a public page for every feature named, numbers with
date, method and source, the public address of the app release, desktop and mobile screenshots that may be published, and
approval of the text by the owner.

The numbers are measurements of one day. When they are updated, change the value and the date together and count again with
the method written next to them. A new address goes into `lib/own-project-slugs.ts` too (language switch).

Tests: `apps/web/src/lib/own-projects.test.tsx` and, on the commercial test stack, `apps/web/e2e/tests/own-projects.spec.ts`.
