# Project brief

`/bg/proektno-rezyume` ↔ `/en/project-summary`. One place where a visitor collects the tool results they choose, reviews
every line and decides whether to attach them to an enquiry. Roadmap modules A03, A08 and A10
([roadmap/aics-20/STATUS_BG.md](roadmap/aics-20/STATUS_BG.md)).

**Off by default.** `PROJECT_BRIEF_ENABLED=false` (API and web). While off, the page answers 404, no tool shows the
button and the API refuses a brief. The API also refuses to start in production with the flag on until
`BLOCKER-BRIEF-STORAGE-01` is closed (see "Open decision").

## The contract

`apps/web/src/lib/project-brief-spec.ts` is the only definition: goals, next steps, constraints, open questions and, per
tool, the facts it may contribute with their labels, unit, limits and origin. `project-brief-spec.json` is generated from
it (`UPDATE_PROJECT_BRIEF_SPEC=1 npx vitest run src/lib/project-brief-spec.test.ts`) and copied to
`apps/api/app/brief/spec.json`; `scripts/test.ps1` compares the copies.

| | |
| --- | --- |
| Holds | Numbers and keys from closed lists. **No free text, no names, no contact details**, so nothing typed into a tool can travel by accident |
| Origin of a value | `entered`, `calculated`, `estimate` (a default the visitor has not changed), `catalogue`, `demo` |
| Amounts | Marked in the contract. "Remove the amounts" leaves all of them out at once; the hourly cost is left out until the visitor includes it |
| Version | Each tool names its version. A result of an older version is marked in the summary and in the CRM |
| Unknown | "I don't know" is a value of its own. It is never turned into zero |

## In the browser

`lib/project-brief-store.ts` keeps the brief in `sessionStorage` under `acs:brief:v1`: this tab only, 12 hours at most,
cleared after a sent enquiry. When storage is not available the brief lives in memory and the page says so. Nothing is
sent until the visitor sends the contact form, and the form shows the exact lines first. Every line there has its own "remove":
the goal, the next step, each constraint, each open question and each fact.

A result in the summary is the one that was added. The tool says when its present result differs; the summary page cannot know the
present inputs of a tool, so it says next to the results that a change has to be added again. The store knows only when the summary
was last changed, not when each result was added, so no time is shown.

A tool offers its result with `<AddToBrief locale tool facts />`; the mapping from the tool to facts is a pure function in
`lib/project-brief-adapters.ts`.

| Tool | Hands over | Stays in the tool |
| --- | --- | --- |
| Advisor | Kind of business, monthly volume, complexity, suggested approaches, number of approval points. In demo mode the last three are marked as an example | Process description, listed software, every text of the answer |
| Readiness | Score, level, blockers, up to three actions | The 12 answers and the scores per area |
| AI team | Agents, complexity, where it runs, who operates it, expected amounts (estimate, only when loaded) | Company profile, departments and a typed department name, settings per agent |
| Finder | Area, suitability, category, approach, risk and blockers of **one** process (the visitor picks which), number of processes | Names of the processes, single ratings |
| Solution builder | Goal, process, capabilities, integrations, data sensitivity, complexity | — |
| Agent library | Chosen agents, one card at a time | — |
| Eight assessments | Score, level and up to five priorities (risks first); each priority can be left out before adding | Answers, metrics, reasons behind a finding |
| ROI comparison | Volume, period and the results of both options | Assumptions of both options |

## With the enquiry

`GET /api/public/form-token` tells the form what this API accepts (`accepts`, `company_required`). A new page therefore
works with an older API and an older page with a new API.

* **Validation.** `app/brief/schemas.py` accepts only the current contract. Any problem inside it is reported as one
  error on `project_brief`; the enquiry can be sent again without the brief.
* **Recalculation.** ROI results are recalculated from the visitor's inputs (`app/brief/roi.py`, same vectors as the
  web). The CRM shows whether the result matches. A result from the browser is never an approved price.
* **Exactly once.** The form sends an operation key with the enquiry. A repeat with the same key and the same content
  returns the first reference; the same key with other content is refused with 409. Only an HMAC of the key and a
  fingerprint are stored, for as long as the enquiry is kept. Two separate enquiries from one address stay separate.
* **Typed text.** It lives in the form only. While something is typed, the browser asks with its own dialog before the page is left:
  another language, a reload, a closed tab (`lib/use-leave-warning.ts`). A link that changes the page without loading it, as in
  the menu, does not ask. After a sent enquiry the form is emptied at once, so Back shows either the confirmation or an empty form.
* **Company.** `CONTACT_COMPANY_OPTIONAL=true` lets a visitor ask for a consultation without a company. A written quote
  always needs one. No placeholder company is ever stored.

## In the CRM

The panel "Project summary from the client" separates what the client entered from what was calculated, with the version
and the server's check. Labels come from the current contract; a key that no longer exists is shown as stored, so an old
enquiry opens after a tool changes. Only administrators see it. The list, the search, the export and the audit log do
not contain it (the audit entry names the tools only).

The panel also names the chosen service, the source and the format version, and says where the staff notes are. When the
contract does not load, the stored keys are shown.

## Open decision (BLOCKER-BRIEF-STORAGE-01)

The cookie policy lists every storage key. Proposed text for section 2, not published and not approved:

> **BG:** `acs:brief:v1` (sessionStorage): резултатите, които сами сте добавили към проектното резюме. Пази се в този
> раздел на браузъра до 12 часа, до затварянето му или до изпращането на запитването. Не съдържа име и контакти.
>
> **EN:** `acs:brief:v1` (sessionStorage): the results you added to the project summary yourself. Kept in this browser
> tab for up to 12 hours, until it is closed or until the enquiry is sent. It holds no name or contact details.

After the owner approves it: change the policy, its version and hash, set `PROJECT_BRIEF_STORAGE_DISCLOSED = True` in
`app/release_gates.py`, then switch the flag on for the API and the web together.

## Database

Migration `0033`: `leads.project_brief`, `leads.submission_key_hash` (unique), `leads.submission_fingerprint`;
`leads.company` becomes nullable. The downgrade stops while an enquiry has no company or carries a project brief, so
nothing is lost.

**Rolling the API back.** The previous API version keeps working on this schema only while every enquiry has a company.
Its `LeadSummaryOut.company` is a plain `str`: one enquiry without a company makes it answer 500 to the list of enquiries
that contains it and to that enquiry's own page. Such enquiries can appear only with `CONTACT_COMPANY_OPTIONAL=true`. Once
there is one (`SELECT id FROM leads WHERE company IS NULL`), fill in its company before the rollback or keep the newer API
version running.
