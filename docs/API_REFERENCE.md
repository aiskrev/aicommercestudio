# API reference

Base path `/api`. From the browser use the website origin `http://localhost:3000/api/...` (same-origin
proxy); directly: `http://localhost:8000/api/...`.

* Interactive docs (development only): `http://localhost:8000/api/docs`
* Machine-readable spec: [`docs/openapi.json`](openapi.json) (OpenAPI 3.1, generated from the code).
  Regenerate it with
  `docker compose --profile test run --rm --no-deps -v "${PWD}:/repo" api-tests python scripts/docs_sync.py --write`.
* `scripts/test.ps1 -Suite api` fails when the spec differs from the code or when a route below is
  missing from this document (`apps/api/scripts/docs_sync.py`).

## Error envelope

Every error has the same shape. Clients branch on `code`, show `detail`, and quote
`request_id` (also returned as the `X-Request-ID` header and present in the API logs) in support requests.

**Language.** `detail` and field `message`s are Bulgarian by default and English when the request
sends `Accept-Language: en` (any `en-*` tag). Other languages fall back to Bulgarian. `code` values
never change with the language. The web app sends the page language on every call; the admin UI
sends the admin language.

```json
{ "detail": "Невалиден CSRF токен. Презаредете страницата.", "code": "csrf_failed", "request_id": "9f2c…" }
```

Validation errors (422) add `errors`:

```json
{
  "detail": "Моля, коригирайте маркираните полета.",
  "code": "validation_error",
  "request_id": "…",
  "errors": [{ "field": "email", "message": "Въведете валиден имейл адрес.", "type": "value_error" }]
}
```

| HTTP | `code` | Meaning |
| --- | --- | --- |
| 400 | `form_token_invalid` | form submitted too fast, token expired, missing or forged |
| 400 | `spam_suspected` | message contains too many links |
| 401 | `unauthorized` | no / invalid / revoked / expired session |
| 401 | `session_expired` | session revoked after `SESSION_IDLE_MINUTES` of inactivity |
| 401 | `invalid_credentials` | wrong e-mail or password (generic, no account enumeration) |
| 403 | `csrf_failed` | missing or wrong `X-CSRF-Token` on a state-changing admin request |
| 403 | `origin_rejected` | cross-site `Origin` on a state-changing request |
| 403 | `forbidden_role` | the staff role does not allow the action (catalogue roles; non-`admin` roles outside the catalogue) |
| 404 | `not_found`, `lead_not_found`, `action_not_found` | unknown route or resource |
| 404 | `domain_not_found`, `service_not_found`, `catalogue_entity_not_found` | unknown or unpublished catalogue entry |
| 404 | `staff_not_found` | unknown staff account |
| 409 | `status_conflict` | `expected_status` no longer matches (another admin changed the lead) |
| 409 | `already_decided` | AI action was already approved/rejected |
| 409 | `key_taken`, `slug_taken`, `invalid_transition`, `domain_archive_not_allowed`, `entity_referenced` | catalogue: duplicate key, concurrent slug clash, action not possible in the current state, delete blocked by links |
| 409 | `own_role`, `last_admin` | staff: changing one's own role; demoting the last active administrator |
| 412 | `revision_conflict` | catalogue: `If-Match` revision is stale |
| 413 | `payload_too_large` | body > 64 KB |
| 422 | `validation_error` | see `errors` |
| 422 | `advisor_declined` | the AI model declined to assess the text |
| 422 | `invalid_filter` | catalogue: unknown filter value or query parameter |
| 422 | `catalogue_incomplete` | catalogue: publishing (or preview) blocked; see `errors` |
| 428 | `precondition_required` | catalogue write without `If-Match` |
| 429 | `rate_limited` | rate limit or locked account; see `Retry-After` |
| 502 | `ai_unavailable` | external AI provider failed |
| 502 | `advisor_invalid_output` | the AI output failed schema validation or was truncated |
| 503 | `advisor_unavailable`, `advisor_busy` | AI provider unreachable / rate-limited |
| 504 | `advisor_timeout` | AI provider did not answer within `ADVISOR_TIMEOUT_SECONDS` (one retry) |
| 500 | `internal_error` | unexpected error (logged with the request id) |

## Health

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | Liveness → `{"status":"ok"}` |
| GET | `/api/health/ready` | Readiness incl. database → 200 or 503 |

## Public (no authentication)

Both submission endpoints share the anti-spam pipeline and rate limits: `CONTACT_RATE_LIMIT` per client per
`CONTACT_RATE_WINDOW_SECONDS` (5 / 600 s) plus `CONTACT_GLOBAL_RATE_LIMIT` overall (60 / 600 s). The limit is
applied before validation, so invalid and spam submissions also count. Stored leads are never readable here.

### `GET /api/public/form-token`
Signed timing token: `{"token": "1761200000.ab12cd34ef56.<sig>"}`, valid between
`FORM_TOKEN_MIN_SECONDS` (3) and `FORM_TOKEN_MAX_AGE_SECONDS` (7200) after issue. `Cache-Control: no-store`.

### `POST /api/public/leads` → 201 — contact inquiry

```json
{
  "service": "seo",
  "name": "Иван Петров",
  "company": "Примерна Фирма ЕООД",
  "email": "ivan@example.com",
  "phone": "+359 88 123 4567",
  "message": "Нуждаем се от технически SEO одит на магазина.",
  "privacy_acknowledged": true,
  "marketing_consent": false,
  "website": "",
  "form_token": "<from /form-token>",
  "locale": "bg"
}
```

| Field | Rules |
| --- | --- |
| service | `maintenance, seo, ai_tools, automation, analytics, integrations, audit, ai_managed, other` |
| locale | optional `bg` (default) or `en` — website language, stored on the lead; other values → 422. The success `message` is returned in this language. |
| ai_managed | only with `service = "ai_managed"` (otherwise 422 `ai_details_service`), optional — see below |
| workshop | optional key of the Workshops & Advisory catalogue the enquiry is about (`ai_strategy_discovery`, `ai_readiness_mapping`, `agent_architecture`, `landing_zone_assessment`, `kubernetes_review`, `devops_gitops_assessment`, `observability_sre`, `ecommerce_integration_discovery`, `rag_data_readiness`, `responsible_ai_review`); other values → 422. Stored as `workshop_key` |
| name / company | 2–120 / 2–160 chars, no links or HTML |
| email | valid address ≤ 254, stored lower-case |
| phone | optional, `+?[0-9 ()-./]{6,40}` |
| message | 20–5000 chars, no control characters, ≤ 3 links, must not contain anything that looks like a credential (422 `secrets`) |
| privacy_acknowledged | must be `true` (timestamp + notice version are stored) |
| marketing_consent | optional, stored separately with timestamp |
| website | honeypot — must be empty (filled → fake 201, nothing stored) |
| unknown fields | rejected (422) — e.g. quote fields are not accepted here |

Response: `{"status": "received", "reference": "3B78AEBC", "message": "…", "inquiry_type": "contact"}`.

#### AI Managed Services details (`ai_managed`)

```json
{
  "service": "ai_managed",
  "locale": "en",
  "message": "Our support agent started giving wrong answers after the last prompt change.",
  "ai_managed": {
    "sector": "ecommerce",
    "system_types": ["customer_support", "knowledge_assistant"],
    "agents_count": "2_5",
    "ai_provider": "Anthropic",
    "hosting": "public_cloud",
    "support_interests": ["monitoring", "cost_optimization"],
    "communication_language": "en",
    "additional_notes": ""
  },
  "...": "all other contact fields"
}
```

| Field | Rules |
| --- | --- |
| sector | `ecommerce, retail, professional_services, manufacturing, logistics, healthcare, finance, software_saas, agency, other` |
| system_types | 1+ of `customer_support, knowledge_assistant, workflow_automation, sales_assistant, document_processing, custom_llm_app, other` (duplicates removed) |
| agents_count | `1, 2_5, 6_20, over_20, unknown` |
| ai_provider | optional, ≤ 120 chars, no links/HTML, no credentials |
| hosting | optional: `vendor_platform, public_cloud, private_server, on_premise, unknown, other` |
| support_interests | 1+ of `monitoring, maintenance, security, cost_optimization, quality_evaluation, incident_support, full_managed` |
| communication_language | `bg` or `en` |
| additional_notes | optional, ≤ 2000 chars, no credentials |
| desired_level | optional: `essential, managed, advanced, unsure` |
| production_status | optional: `production, pilot, development` |
| technical_owner | optional: `yes, no` |
| access_readiness | optional: `read_access, needs_approval, not_possible, unknown` |
| test_environment | optional: `yes, no, unknown` |
| data_sensitivity | optional: `public_internal, personal, special` |
| change_frequency | optional: `rarely, monthly, weekly, unknown` |
| response_needs | optional: `business_hours, faster, unsure` |
| unknown fields | rejected (e.g. `api_key`) |

The eight qualification fields (AI Managed Services v2) are optional, so older clients keep working.
Field errors inside `ai_managed` are reported with flat names (`ai_system_types`, `ai_provider`, …).
Stored in `leads.service_details` as `{"kind": "ai_managed", ..., "qualification": {...}}`. The
`qualification` object is the admin triage (suggested level, readiness, reasons), computed on the server
([AI_MANAGED_SERVICES_V2.md](AI_MANAGED_SERVICES_V2.md)). Neither is ever returned by public endpoints.

### `POST /api/public/quote-requests` → 201 — request for a written quote

All contact fields plus:

| Field | Rules |
| --- | --- |
| platform | required: `shopify, woocommerce, custom, other, none` |
| budget_range | required: `undisclosed, under_2500, 2500_10000, 10000_25000, over_25000` (indicative, not a price) |
| timeline | required: `asap, within_1_month, within_3_months, flexible` |
| website_url | optional http(s) URL ≤ 300; scheme added if missing (`example.bg` → `https://example.bg`) |

Response as above with `"inquiry_type": "quote"`.

Both lead endpoints accept an optional `advisor_assessment_id` (UUID of a stored advisor assessment).
A valid, unexpired, not yet linked assessment is attached to the new lead; an unknown, expired or
already linked id is ignored and never blocks the request.

## Public: AI Business Automation Advisor

Details, safety controls and limits: [AI_ADVISOR.md](AI_ADVISOR.md).

### `GET /api/public/advisor/status`

```json
{ "mode": "demo", "disclaimer": "Демонстрационен режим: …", "retention_days": 30, "description_min": 40, "description_max": 2000 }
```

The disclaimer follows `Accept-Language` (`bg` | `en`).

### `POST /api/public/advisor/assessments` → 201

Rate limited per client and globally (`ADVISOR_*`), requires a form token. No personal-data fields exist;
unknown fields are rejected. Optional `locale` (`bg` default | `en`) selects the language of the generated
assessment, disclaimer and notices (the demo engine uses English templates; the AI provider is
instructed to answer in English).

| Field | Rules |
| --- | --- |
| business_type | `online_store, retail, wholesale, services, professional, manufacturing, logistics, hospitality, agency, other` |
| process_description | 40–2000 chars, no control characters, ≤ 3 links (links, e-mails and phones are removed before processing) |
| monthly_volume | `under_100, 100_500, 500_2000, 2000_10000, over_10000` |
| team_size | `solo, 2_5, 6_20, 21_50, over_50` |
| tools | list of `shopify, woocommerce, other_ecommerce, spreadsheets, google_workspace, microsoft_365, email, crm, erp, accounting, invoicing, courier, payments, helpdesk, messaging, none` (duplicates removed; `none` is dropped if combined) |
| other_tools | optional, ≤ 200 chars, no links/HTML |
| save_assessment | bool, default `true`; `false` → nothing is stored |
| form_token | from `GET /api/public/form-token`, ≥ 3 s old |
| contract_version | `"1"` (default; the original contract, response unchanged) or `"2"` |
| context | V2 only, required there: `{goal: save_time\|reduce_errors\|faster_response\|handle_growth\|better_visibility, data_sensitivity: none\|business\|personal\|financial\|special_category, customer_facing: bool, system_access: api\|exports\|manual_only\|unknown, change_capacity: no_it\|external_it\|internal_it}`; rejected on V1 |
| include_roadmap | V2 only, bool (default `false`): add the indicative 30/60/90-day roadmap |

V2 responses add `contract_version: "2"` and `insights` (classified opportunities, feasibility with factors,
risk profile, up to four service domains, approval checkpoints, integration and security prerequisites,
a pilot, the optional roadmap and a provenance note). Every insight carries `basis[]` (`source`: `input`,
`assessment` or `rule`). Insights are computed by fixed rules on the server, never by the model
([AI_ADVISOR_V2.md](AI_ADVISOR_V2.md)).

```json
{
  "assessment_id": "b20e2bcc-…", "reference": "B20E2BCC", "mode": "demo", "provider": "mock", "model": "rule-based-v1",
  "disclaimer": "Демонстрационен режим: …", "notices": [], "stored": true,
  "expires_at": "2026-11-22T15:16:06Z", "created_at": "2026-10-23T15:16:06Z",
  "assessment": {
    "problem_summary": "…", "opportunities": [{ "title": "…", "description": "…", "approach": "integration", "priority": "high" }],
    "proposed_workflow": [{ "title": "…", "description": "…", "actor": "system", "requires_human_approval": true }],
    "integrations": [{ "system": "WooCommerce", "purpose": "…", "access": "read_write" }],
    "human_approvals": [{ "decision": "…", "reason": "…" }], "data_protection": ["…"],
    "risks": [{ "risk": "…", "mitigation": "…" }], "complexity": { "level": "medium", "rationale": "…" },
    "phases": [{ "name": "…", "description": "…", "deliverables": ["…"], "indicative_duration": "2–3 седмици" }],
    "clarification_questions": ["…"], "next_steps": ["…"]
  }
}
```

Errors: `422 validation_error`, `400 form_token_invalid`, `429 rate_limited`, `504 advisor_timeout`,
`503 advisor_busy`, `503 advisor_unavailable`, `422 advisor_declined`, `502 advisor_invalid_output`.

## Public: withdrawing marketing consent (no account)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/public/marketing/withdraw` | `{token, locale}` → `{status: "withdrawn" \| "already_withdrawn"}`; 404 `token_invalid` for a missing, tampered or never-issued token (one generic answer); rate-limited per client and for the whole endpoint. The token is the opaque value from the link a staff member prepared with `POST /api/admin/compliance/leads/{lead_id}/marketing-withdrawal-link`; it carries no lead id or personal data and is stored only as a hash. The withdrawal is idempotent, recorded as an append-only `legal_events` row (source `self_service`), and leaves the inquiry itself untouched. A page that merely opens the link changes nothing: the browser page asks for one click |

## Public: AI readiness assessment

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/public/readiness/meta` | rubric and model versions, whether e-mail delivery is available |
| POST | `/api/public/readiness/report` | anonymous PDF report; nothing stored; form token and rate limit |
| POST | `/api/public/readiness/submissions` | optional hand-off to the team with consent → lead (`service=audit`, details in `service_details`) |

Admins download a submission's PDF from `GET /api/admin/leads/{id}/readiness-report`. Fields,
limits and errors: [READINESS_REPORTS.md](READINESS_REPORTS.md#api).

## Public: AI team configurator

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/public/team/meta` | model and assumption versions, published cost assumptions |
| POST | `/api/public/team/estimate` | plan, security, data flows and costs for three scenarios; nothing stored |
| POST | `/api/public/team/report` | PDF plan; nothing stored |
| POST | `/api/public/team/configurations` | save a configuration privately → secret link token (only its SHA-256 hash is stored; expires) |
| POST | `/api/public/team/configurations/lookup` | load a saved configuration; the token is sent in the body, never in a URL |
| POST | `/api/public/team/submissions` | optional consultation with consent → lead with the linked configuration |

Admins download a consultation's plan from `GET /api/admin/leads/{id}/team-report`. Fields, limits,
cost model and errors: [TEAM_CONFIGURATOR.md](TEAM_CONFIGURATOR.md#api).

## Public: AI solution builder

The builder runs in the browser and calls no API. Only an explicit enquiry does.

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/public/solution/enquiries` → 201 | optional: `{model_version, code, locale, name, email, company, message?, privacy_acknowledged: true, marketing_consent (default false), website (honeypot), form_token}` → `{status, reference, message}`. `code` is the enumerated share code (`^[a-z0-9_.-]+$`, ≤ 200). The server decodes it and checks the composition rules itself. 422 `solution_invalid` (`errors[].type` = the broken rule, `malformed` or `incomplete`; nothing is stored), 422 `solution_model` for a stale `model_version`, 400 `form_token_invalid` / `spam_suspected`; contact-form rate limit. Creates a lead (`service = ai_agents`, `source = solution_builder`) with the design derived on the server. |

Rules, vectors and the admin view: [SOLUTION_BUILDER.md](SOLUTION_BUILDER.md#api).

## Public: project configurator

Off by default (`PROJECT_CONFIGURATOR_ENABLED=false`): while off, every route below answers 404. No route accepts
an amount; prices are read from the published schedule on the server and are indicative.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/public/configurator/meta` | `{model_version, schedule_version}`; `Cache-Control: no-store`. |
| POST | `/api/public/configurator/review` | `{model_version, answers}` → the deterministic review: `{model_version, schedule_version, currency, owner_approval, tax_treatment, binding: false, package, service, delivery, items[{kind, key, reason, band{unit, from, typical} \| null}], included[], unpriced[], assumptions[], exclusions[], totals{one_time_from, monthly_from, primary_priced}, human_review{required: true, reasons[]}}`. `answers` holds enumerations and booleans only (unknown fields are refused). 422 `unsupported_combination` (`errors[].type` = the rule, for example `feature_not_for_type:shipping`), 422 `configurator_model` for a stale `model_version`; own rate limit (`CONFIGURATOR_REVIEW_RATE_LIMIT`). Stores nothing. The response also has `explanation{why[], drivers[{key, effect, item, switches_package}], open_questions[], scopes[{key, answers, added[], removed[], package, delivery, items[], unpriced[], totals}]}`; keys only, no text. |
| POST | `/api/public/configurator/submissions` → 201 | `{model_version, answers, submission_id (UUID), locale, goals?, special_requirements?, name, email, company, phone?, privacy_acknowledged: true, marketing_consent (default false), website (honeypot), form_token}` → `{status, reference, message}`. Creates one lead per `submission_id` (`inquiry_type = quote`, `source = project_configurator`) with the review computed on the server; the same `submission_id` again answers 200 with the first reference and creates nothing. 400 `form_token_invalid` / `spam_suspected`; contact-form rate limit. Optional `schedule_version` (of the review the visitor read): 409 `price_schedule_changed` when the published schedule is another one, unless this `submission_id` is already stored. |

Model, rules and the page: [PROJECT_CONFIGURATOR.md](PROJECT_CONFIGURATOR.md).

## Public: quote basket

Off by default (`QUOTE_BASKET_ENABLED=false`): while off, every route below answers 404. A basket holds inputs only;
every answer recomputes the lines from the published schedule. No route accepts an amount. All routes except the
first need the `X-Basket-Token` header (the token returned once on creation; never in a URL, never a cookie); an
unknown token and an expired basket both answer 404 `basket_not_found`.

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/public/quote-basket` → 201 | `{locale, item?}` → `{token, basket}`. Starts a basket, optionally with a first item. Own creation rate limit. |
| GET | `/api/public/quote-basket` | The basket: `{status, version, expires_at, locale, model_version, schedule_version, currency, owner_approval, tax_treatment, binding: false, max_items, items[{id, kind, needs_update, answers, review, extra{group, key, band}}], totals{one_time_from, monthly_from, priced_lines, unpriced_lines}, unpriced[{item_id, key}], assumptions[], exclusions[], human_review{required: true, reasons[]}, reference}`. |
| POST | `/api/public/quote-basket/items` → 201 | `{expected_version, item}` where `item` is `{kind: "configuration", model_version, answers}` or `{kind: "extra", group, key}` → the basket. 409 `basket_changed` (stale version) or `basket_submitted`; 422 `basket_full`, `duplicate_item`, `unknown_offer`, `unsupported_combination`. |
| PUT | `/api/public/quote-basket/items/{item_id}` | `{expected_version, item}` → the basket. Replaces an item (edit a configuration). 404 `item_not_found`; otherwise as above. |
| DELETE | `/api/public/quote-basket/items/{item_id}` | `?expected_version=` → the basket. |
| DELETE | `/api/public/quote-basket` → 204 | Discards the basket. |
| POST | `/api/public/quote-basket/submit` → 201 | `{expected_version, locale, goals?, special_requirements?, name, email, company, phone?, privacy_acknowledged: true, marketing_consent (default false), website (honeypot), form_token}` → `{status, reference, message}`. Creates one lead (`inquiry_type = quote`, `source = quote_basket`) with the view computed on the server; sending the same basket again answers 200 with the first reference. 422 `basket_empty` or `basket_needs_update`; 409 `basket_changed`; 400 `form_token_invalid` / `spam_suspected`; contact-form rate limit. |

Ownership, concurrency, expiry and storage: [QUOTE_BASKET.md](QUOTE_BASKET.md).

## Customer account: own quote requests

Off with customer accounts. Needs a signed-in customer with a verified e-mail; ownership is the account's own address
(see [ACCOUNTS_HARDENING.md](ACCOUNTS_HARDENING.md)).

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/accounts/quote-requests` | The account's own quote and contact requests, newest first (50 at most): `[{reference, created_at, kind: contact\|quote\|configurator\|basket\|tool, service, quotation_status: published\|accepted\|declined\|withdrawn\|expired\|null}]`. `quotation_status` only while quotations are on, and only a state: never a link or content. 401 without a session; read rate limit. |

`GET /api/accounts/me` also returns `email_verified`, `created_at`, `privacy_notice_version` and `status` (`active` or `deletion_requested`), read-only.

## Quotations (client-facing and staff)

Off by default (`QUOTATIONS_ENABLED=false`): while off, every route below answers 404. A quotation shows one approved,
immutable version of a proposal. The client's secret is sent in a request body (the page keeps it in the URL fragment),
never in a URL. The system sends nothing: staff send the link themselves.

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/public/quotations/view` | `{token}` → `{reference, status, kind, title, company, locale, published_at, valid_until, version, content, decision, open}`. `content` is the approved version, or null once withdrawn or `superseded` by a newer version; `document` says whether a PDF is offered. Counts as a view. 404 `quotation_not_found` for an unknown link; own rate limit. |
| POST | `/api/public/quotations/decision` | `{token, decision: accept\|decline, name, note?, confirmed: true}` → the same view. Records the answer once; the same answer again changes nothing; 409 `quotation_closed` for a different answer, a withdrawn or an expired quotation; 404, 422 and the stricter rate limit as above. |
| POST | `/api/public/quotations/document` | `{token}` → the approved text as a PDF. Needs `PROPOSAL_DOCUMENTS_ENABLED` too (404 otherwise); own rate limit; 409 `quotation_closed` once withdrawn or superseded. |
| GET | `/api/admin/leads/{lead_id}/proposals/{proposal_id}/quotation` | Administrator. The latest quotation of the proposal (status, version, validity, views, answer) or null. The link is never returned. |
| POST | `/api/admin/leads/{lead_id}/proposals/{proposal_id}/quotation` → 201 | Administrator. `{expected_revision, valid_until?, other_live?: replace\|keep}` → `{token, quotation}`; the link token is shown once. 409 `other_quotation_live`, `earlier_accepted`, `proposal_not_approved`, `quotation_exists`, `quotation_accepted`, `opportunity_stale`; 422 `validity_in_the_past`. |
| POST | `/api/admin/leads/{lead_id}/proposals/{proposal_id}/quotation/withdraw` | Administrator. `{expected_revision, note}` → the quotation. 409 `quotation_closed`, `opportunity_stale`; 404 `quotation_not_found`. |

Pipeline, rules, gate and tests: [QUOTATIONS.md](QUOTATIONS.md).

## Commercial customer projects (customer and staff)

Off by default (`COMMERCIAL_PROJECTS_ENABLED=false`; the customer routes also need `CUSTOMER_ACCOUNTS_ENABLED`): while off,
every route below answers 404. Customer routes need a customer session (`X-CSRF-Token` on POST), act on the caller's own
workspace (or one they belong to, `X-Workspace`), answer `Cache-Control: no-store` and never take a workspace id or an
amount. A project of another workspace and a draft answer 404 `project_not_found`. Staff routes need the `admin` role (editors and
viewers reach only the catalogue, never customer data).

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/projects` | The workspace's projects, newest first, drafts excluded: `[{id, reference, title, status, updated_at, open_requests}]`. |
| GET | `/api/projects/{project_id}` | One project: summary, `scope` (copy of the accepted quotation's approved version) and `scope_version`, `milestones`, `events` (staff appear as `team`, internal notes never), contract and invoice references, maintenance plan, `revision`, and `allowed_actions` decided by the server. |
| POST | `/api/projects/{project_id}/decision` | `{expected_revision, action: approve_scope\|accept_completion\|request_changes, note?}` → the project. Owner and `billing` only (403 `role_not_allowed`); a repeat returns the recorded result; 409 `project_stale`, `project_transition`; 422 `note_required`. |
| POST | `/api/projects/{project_id}/changes/{change_id}/decision` | Needs `PROJECT_CHANGES_ENABLED` (404 while off). `{expected_revision, decision: agree\|decline, note?}` → the project. Owner and `billing` only (403 `role_not_allowed`); once: a repeat returns the recorded answer; 404 `change_not_found`; 409 `change_stale`, `change_closed`; 422 `note_required`. |
| POST | `/api/projects/{project_id}/requests` → 201 | `{kind: change_request\|support, body}` (3–2000 characters) → the project. Every member may send. |
| GET | `/api/admin/projects` | Administrator. All projects, newest activity first, with the customer's e-mail; `?status=` and `?lead_id=` filters; 422 `invalid_status`. |
| GET | `/api/admin/projects/{project_id}` | Administrator. One project with internal notes, the customer, the inquiry and the possible staff moves. |
| POST | `/api/admin/leads/{lead_id}/projects` → 201 | Administrator. `{account_email, title, summary?, quotation_id?, contract_reference?}` creates a draft for a verified, non-erased account from an accepted quotation; the same request again returns the first project (200). 422 `account_not_found`, `quotation_required`; 409 `quotation_not_accepted`, `project_title_exists`. |
| PATCH | `/api/admin/projects/{project_id}` | Administrator. `{expected_revision, title?, summary?, contract_reference?, clear_contract_reference?, invoice_references?, maintenance_plan?, maintenance_note?}`. 409 `project_stale`. |
| PUT | `/api/admin/projects/{project_id}/milestones` | Administrator. `{expected_revision, milestones: [{id?, title, description?, indicative_timing?, status, waiting_on?: none\|client\|third_party, dependency?}]}` (20 at most) replaces the plan. |
| PUT | `/api/admin/projects/{project_id}/results` | Administrator. `{expected_revision, links: [{criterion, document_id? \| milestone_id?}]}` replaces the links between acceptance criteria and results. 422 `criterion_unknown`, `document_unknown`, `milestone_unknown`. |
| PUT | `/api/admin/projects/{project_id}/handover` | Administrator. `{expected_revision, items: [{key, state, holder, note?, internal_note?, document_id?}]}`, every line once; text that looks like a credential answers 422. |
| POST | `/api/admin/projects/{project_id}/handover/publication` | Administrator. `{expected_revision, published}`. 409 `handover_too_early`; 422 `handover_incomplete`. |
| POST | `/api/admin/projects/{project_id}/changes` → 201 | Administrator, with `PROJECT_CHANGES_ENABLED`. `{title, reason?, scope_impact, price_kind, price_amount?, time_kind, time_days?, request_id?}` creates a draft. 409 `change_not_allowed`, `change_title_exists`; 404 `request_not_found`. |
| PUT | `/api/admin/projects/{project_id}/changes/{change_id}` | Administrator. The same fields with `expected_revision`; drafts only (409 `change_locked`, `change_stale`). |
| POST | `/api/admin/projects/{project_id}/changes/{change_id}/propose` | Administrator. `{expected_revision}` shows the change to the customer and fixes its text. |
| POST | `/api/admin/projects/{project_id}/changes/{change_id}/withdraw` | Administrator. `{expected_revision}`; an answered change stays (409 `change_closed`). |
| POST | `/api/admin/projects/{project_id}/transition` | Administrator. `{expected_revision, to, note?}`; `to` never includes `approved` (422). 409 `project_transition`, `project_stale`; 422 `note_required`. |
| POST | `/api/admin/projects/{project_id}/events` → 201 | Administrator. `{kind: update\|delivery, visibility: client\|internal, body}`; a client-visible note on a draft is refused (409 `project_draft`). |
| POST | `/api/admin/projects/{project_id}/requests/{request_id}/reply` | Administrator. `{body, state: answered\|closed}` answers a customer's request. |

Lifecycle, roles, data and tests: [COMMERCIAL_PROJECTS.md](COMMERCIAL_PROJECTS.md).

## Project documents (customer and staff)

Off by default (`PROJECT_DOCUMENTS_ENABLED=false`, needs `COMMERCIAL_PROJECTS_ENABLED`; the customer routes also need
`CUSTOMER_ACCOUNTS_ENABLED`): while off, every route below answers 404. Uploading needs `PROJECT_UPLOADS_ENABLED`, and a
customer's upload also `PROJECT_CLIENT_UPLOADS_ENABLED` (404 while off). A file is the **raw body** of an upload
(`Content-Type: application/octet-stream`, 415 otherwise); its details are URL-encoded headers `X-File-Name`,
`X-Document-Title`, `X-Document-Category`, `X-Version-Note` and, for a new version, `X-Expected-Version`. Answers are
`no-store`. A project or document of another workspace, a draft and an archived document answer 404.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/projects/{project_id}/documents` | The published documents of the project with their versions, the current approval of each version, feedback, `limits` (allowed types, size, whether uploads are offered) and `can_decide`. |
| POST | `/api/projects/{project_id}/documents` → 201 | Upload a file as a new document (customer; category `brief`, `feedback` or `other`). 413 `file_too_large`; 422 `file_type_not_allowed`, `file_content_invalid`, `category_not_allowed`; 409 `document_limit`. The same bytes again: 200. |
| POST | `/api/projects/{project_id}/documents/{document_id}/versions` → 201 | A new version of a document the customer's side started; `X-Expected-Version` required. 409 `version_conflict`, `version_limit`, `document_origin`. |
| GET | `/api/projects/{project_id}/documents/{document_id}/versions/{number}/download` | The file as an attachment (authorized and logged). 409 `document_not_scanned`, `document_infected`; 410 `document_purged`. |
| POST | `/api/projects/{project_id}/documents/{document_id}/comments` → 201 | `{version, body}` feedback on a published version. |
| POST | `/api/projects/{project_id}/documents/{document_id}/review` | `{version}` marks the version the member has read; `since_review` of the document then compares with it. Every member, for themselves. 409 `version_conflict`. |
| POST | `/api/projects/{project_id}/approvals/{approval_id}/decision` | `{expected_version, decision: approve\|reject, comment?}`. Owner and `billing` only (403 `role_not_allowed`); once: a repeat returns the recorded result; 409 `approval_closed`, `approval_superseded`, `version_conflict`; 422 `note_required`. |
| GET | `/api/admin/projects/{project_id}/documents` | Administrator. Every document, drafts, scan results and uploader included. |
| POST | `/api/admin/projects/{project_id}/documents` → 201 | Administrator. Upload a draft (raw body, as above; any category). |
| POST | `/api/admin/projects/{project_id}/documents/{document_id}/versions` → 201 | Administrator. A new draft version of a team document; `X-Expected-Version` required. |
| GET | `/api/admin/projects/{project_id}/documents/{document_id}/versions/{number}/download` | Administrator. Any version not found infected (logged). |
| POST | `/api/admin/projects/{project_id}/documents/{document_id}/versions/{number}/publish` | Administrator. Makes a draft visible to the customer; a repeat changes nothing. 409 `project_draft`, `document_not_scanned`, `document_infected`, `version_state`. |
| POST | `/api/admin/projects/{project_id}/documents/{document_id}/versions/{number}/withdraw` | Administrator. Takes a version back; closes its open approval request. |
| POST | `/api/admin/projects/{project_id}/documents/{document_id}/versions/{number}/scan` | Administrator. `{result: clean\|infected\|failed}` records a scan result (the system runs no scanner). An infected result withdraws the version. |
| POST | `/api/admin/projects/{project_id}/documents/{document_id}/versions/{number}/approvals` → 201 | Administrator. `{message?}` asks the customer to decide on the latest published version; a repeat returns the open request (200). 409 `version_not_current`, `document_origin`. |
| POST | `/api/admin/projects/{project_id}/approvals/{approval_id}/withdraw` | Administrator. Withdraws an open request. |
| POST | `/api/admin/projects/{project_id}/documents/{document_id}/archive` | Administrator. Hides the document from the customer and closes its open request. |
| POST | `/api/admin/projects/{project_id}/documents/{document_id}/comments` → 201 | Administrator. `{version, body}`. |

Security, retention and tests: [PROJECT_DOCUMENTS.md](PROJECT_DOCUMENTS.md).

### Delivery of project e-mail (staff)

Off by default (`PROJECT_NOTIFICATIONS_ENABLED=false`; the route needs `COMMERCIAL_PROJECTS_ENABLED`). The e-mail itself is
queued in the outbox and sent by `python -m app.cli outbox-run`; see [PROJECT_NOTIFICATIONS.md](PROJECT_NOTIFICATIONS.md).

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/admin/projects/{project_id}/notifications` | Administrator. The project's outbox rows, newest first (100 at most): `[{id, kind, locale, status: pending\|sent\|failed\|blocked, attempts, last_error, created_at, sent_at}]`. Never an address, a subject or a text. |

## Admin CRM (administrators)

Every route needs the `admin` role (editors and viewers reach only the catalogue); answers are `no-store`; changes are
audited with ids only. Rules, limits and tests: [ADMIN_CRM.md](ADMIN_CRM.md).

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/admin/crm/admins` | Active administrators `[{id, name}]`, for choosing an owner or an assignee. |
| PUT | `/api/admin/leads/{lead_id}/owner` | `{owner_id: uuid\|null, expected_owner_id?}` sets or clears the owner of an enquiry; a repeat changes nothing. 409 `owner_stale`. 422 `assignee_invalid` for anyone who is not an active administrator. |
| GET | `/api/admin/leads/{lead_id}/tasks` | The follow-up tasks of an enquiry. |
| POST | `/api/admin/leads/{lead_id}/tasks` → 201 | `{title, due_on?, assignee_id?}`; the assignee defaults to the owner, else the caller. 422 `due_in_past`, `assignee_invalid`; 409 `task_limit` (50 open per enquiry). |
| PATCH | `/api/admin/tasks/{task_id}` | `{expected_revision, title?, due_on?, clear_due?, assignee_id?, clear_assignee?, state?: open\|done\|cancelled}`. 409 `task_stale`; a repeat changes nothing. |
| GET | `/api/admin/crm/tasks` | Follow-ups across enquiries: `?assignee=me\|none\|<id>&state=&due=overdue\|week\|none&page=&page_size=`; open work first. Shows the enquiry's reference and service, never the customer's details. |
| GET | `/api/admin/crm/overview` | `?days=` (1 to 365). Counts of real records: enquiries, pipeline, quotations, projects, follow-ups, workload per owner. No amounts, no forecast, no rates. |
| GET | `/api/admin/leads/{lead_id}/timeline` | Audit, notes, proposals, quotations, projects and tasks of one enquiry, newest first (300 at most). |
| GET | `/api/admin/leads/{lead_id}/customer` | Whether a customer account exists behind the enquiry and is verified, and its projects and quotations. |
| GET | `/api/admin/crm/leads.csv` | The pipeline export (CSV attachment): the lead filters plus `owner` and `qualification`; a whitelist of columns without personal data; formula-safe; at most 5000 rows; audited. |
| GET | `/api/admin/crm/features` | Which optional CRM parts are on: `{today, proposal_documents}`. |
| GET | `/api/admin/crm/today` | Open enquiries in six groups with the reasons: `?owner=me\|none\|<id>&group=`; counts, the working schedule and the first-reply figures. 404 while `CRM_TODAY_ENABLED` is off, like the next three. |
| GET | `/api/admin/leads/{lead_id}/work` | Recorded replies and corrections of one enquiry, whose turn it is and the first reply. |
| POST | `/api/admin/leads/{lead_id}/work` | `{expected_version, kind: reply\|client_reply\|correction\|undo\|question, …}` adds an entry; nothing is sent. 409 `work_stale`, `undo_not_possible`, `work_limit`; 422 `occurred_in_future`, `occurred_before_enquiry`, `due_in_past`. |
| GET | `/api/admin/leads/{lead_id}/next-question` | A suggested wording of the next question, by fixed rules, in the language of the enquiry. |

`GET /api/admin/leads` also takes `owner` (`me`, `none` or an administrator id) and `qualification`
(`unassessed`, `qualified`, `not_qualified`, `on_hold`), and every lead has `owner_id` and `owner_name`.

## Interactive demonstrations (public)

Public, stateless and deterministic; no cookie, no storage, no AI provider. Limited per address (`DEMO_RATE_LIMIT`). See
[AI_DEMONSTRATIONS.md](AI_DEMONSTRATIONS.md).

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/public/demos` | The eight scenarios: `[{key, fields: [{key, options}], service, configurator}]` (cacheable). |
| POST | `/api/public/demos/{scenario}/run` | `{inputs: {<field>: <option>, ...}, note?}` (exactly the scenario's fields, each one of its options; a note of at most 280 plain-text characters that is only flagged, never obeyed or echoed) → `{scenario, simulated: true, executed: false, steps: [6 × {key, status, code, items}], risk, requires_approval, params, service, configurator, limitations}`. 404 `demo_not_found`; 422 `fields_mismatch`, `option_not_allowed` or a validation error; 429. |
| POST | `/api/public/demos/flows/{flow}/run` | Demonstrations with branches, 404 `not_found` while `DEMO_FLOWS_ENABLED` is off. `{case: normal \| missing \| person, decisions: [provide \| take_over \| approve \| refuse \| retry, ...]}` (the whole path so far, at most 6) → `{flow, case, simulated: true, executed: false, state: waiting \| stopped \| finished, attempt, attempts, allowed, stages: [7 × {key, actor, status, code, items}], record: [4 × {key, before, after, by}], risk, requires_approval, service}`. 404 `demo_not_found`; 422 `decision_not_allowed` (for example anything but `retry` after a refusal) or a validation error; 429 (own limit, four times `DEMO_RATE_LIMIT`). |

## Public: assessment engine

Deterministic questionnaire assessments ([ASSESSMENT_PLATFORM_ARCHITECTURE.md](ASSESSMENT_PLATFORM_ARCHITECTURE.md)).
Definitions with status `preview` are served only when `ASSESSMENTS_PREVIEW_ENABLED=true`.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/public/assessments` | the definitions that may be served (`?locale=bg\|en`) |
| GET | `/api/public/assessments/{key}` | localized questions, options and ranges (no points or weights); 404 `assessment_not_found` |
| POST | `/api/public/assessments/{key}/score` | `{schema_version, definition_version, locale, answers, save}` → localized result; with `save: true` also a secret link token (only its SHA-256 hash is stored; expires). 409 `assessment_version_outdated` (current version in `errors[0].message`), 422 `assessment_invalid_answers` (`errors[].field` = `answers.<question>`, `type` = missing_required, unknown_question, invalid_type, invalid_option, out_of_range, too_many_selections, duplicate_selection, inconsistent) |
| POST | `/api/public/assessments/results/lookup` | `{token}` → the saved result, re-scored with its own definition version; 404 `assessment_result_not_found` |
| POST | `/api/public/assessments/results/delete` | `{token}` → 204; deletes the saved result (idempotent) |
| POST | `/api/public/assessments/results/report` | `{token, format}` (`pdf` default \| `json`), `?locale=bg\|en` → the report of the saved result the token opens: `application/pdf` (`attachment; filename="doklad-ocenka.pdf"` / `"assessment-report.pdf"`, `no-store`, `nosniff`) or the same document as JSON for the HTML view. 404 `assessment_result_not_found`, 413 `report_too_large`, 503 `report_unavailable`; own limit `ASSESSMENT_REPORT_RATE_LIMIT` |
| POST | `/api/public/assessments/results/consultation` → 201 | optional: `{token, locale, name, email, company, message?, privacy_acknowledged: true, marketing_consent (default false), website (honeypot), form_token}` → `{reference, message}`; creates a lead (`source = engineering_assessment`) linked to the saved result. 409 `assessment_consultation_exists`, 400 `form_token_invalid` / `spam_suspected`; contact-form rate limit |

Results include `dimensions[].level` (maturity per area), `recommendations[]` with `kind` (`recommendation`,
`risk`, `quick_win`, `target_state`, `pattern`, `context`), `horizon` (30 \| 60 \| 90 \| null), `domains`, `track`
(`configuration` \| `engineering` \| `ai` \| null) and
`because` (the inputs or thresholds that triggered the finding), plus `roadmap`, `domains` and `inputs`
(each answer with its `evidence`: `practice`, `metric` or `context`).

## Public: service catalogue (read-only)

Published content only. Responses are built from the publication snapshots of published domains and
services; drafts, archived entries, unpublished edits, ids, revisions, lifecycle status and audit
data never appear. References to entries that are not published are left out.

* **Language:** `locale=bg|en`. Without it the `Accept-Language` header decides; anything else falls
  back to `bg`. There is no text fallback between languages; every published entry is complete in
  both.
* **Unknown query parameters** answer 422 `invalid_filter`. A typo never silently changes a result.
* **Rate limit:** `CATALOGUE_RATE_LIMIT` (120) per client address and `CATALOGUE_GLOBAL_RATE_LIMIT`
  (3000) for all clients, per `CATALOGUE_RATE_WINDOW_SECONDS` (60) → 429 `rate_limited`.
* **Caching:** `Cache-Control: public, max-age=60, stale-while-revalidate=300`, `Vary:
  Accept-Language` and a strong `ETag` (a hash of the response). `If-None-Match` with the same tag
  answers 304 without a body.
  * The API keeps the parsed snapshots in process. Each request checks the number of published
    entries and the latest publication time, so a publish or archive is served on the next request.
  * A shared cache may serve the previous version for up to 60 s, and for up to 5 more minutes while
    it revalidates.
* **Errors:** 404 `domain_not_found` / `service_not_found`; 422 `validation_error` (bad key, slug,
  enum, bounds) or `invalid_filter`.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/public/catalogue/domains` | `{locale, items, total, limit, offset}`; `limit` 1–100 (default 50), `offset` ≥ 0. Order: band (AI systems, engineering and platforms, operations and advisory), then position, then key. Item: `key, code, band, icon, slug, alternate_slugs{bg,en}, name, summary, delivery_status` (highest family status), `service_count`. |
| GET | `/api/public/catalogue/domains/{key}` | Domain detail: the summary fields plus `body, cta_label, contact_service` (lead category for the contact form), `seo{title,description}, deliverables[], families[]` (`key, name, summary, delivery_status, prerequisite, services[], via[]`), `services[]` (published entries whose primary domain this is) and `related_domains[]`. |
| GET | `/api/public/catalogue/domains/by-slug/{slug}` | The same, by the slug **in the requested locale** (the other locale's slug → 404). |
| GET | `/api/public/catalogue/services` | `{locale, items, total, limit, offset}`; `limit` 1–100 (default 20). Filters: `domain` (key, repeat for OR; unknown → 422 `invalid_filter`), `offering_type` (`service`/`assessment`/`workshop`), `delivery_status` (`available`/`custom`/`planned`), `q` (substring of name or summary, ≤ 100). `sort=catalogue` (default): primary domain order, then type, position, key; `sort=name`: name in the locale, then key. Item: `key, offering_type, slug, alternate_slugs, name, short_name, summary, delivery_status, primary_domain{key,code,slug,name}, is_entry_offer, custom_page, duration{min_days,max_days}`. |
| GET | `/api/public/catalogue/services/{key}` | Service, assessment or workshop detail: the summary fields plus `body, seo, lead_category, capabilities[{title,description}], deliverables[], families[{key,name,domain}]` and `related{services, assessments, workshops}`. |
| GET | `/api/public/catalogue/services/by-slug/{slug}` | The same, by the slug in the requested locale. |
| GET | `/api/public/catalogue/services/{key}/related` | `{locale, key, related}`. The service's explicitly related entries, plus the published assessments and workshops of its primary domain. |

## Admin authentication

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/admin/auth/login` | `{"email","password"}` → `acs_session` (HttpOnly, SameSite=Lax, Secure in production) + `acs_csrf` (SameSite=Strict) cookies and `{"user", "expires_at", "mfa"}`. `mfa` is `null` for a full session, `"verify"` when the account has TOTP (the cookie holds a 15-minute **pending** session: next call `mfa/verify`), or `"enrol"` when `ADMIN_MFA_REQUIRED=true` and the account has no TOTP (next: `mfa/setup` + `mfa/confirm`). 401 `invalid_credentials`; 429 `rate_limited` from the per-IP/per-e-mail limiter **or** the persistent lockout (`LOGIN_LOCKOUT_THRESHOLD` consecutive failures of passwords and codes together → locked `LOGIN_LOCKOUT_MINUTES`). Unknown e-mails behave identically. |
| POST | `/api/admin/auth/mfa/verify` | **Pending `verify` session only**, CSRF. `{"code"}`: a 6-digit TOTP code or a one-time recovery code → a new full session (new cookies) and `SessionOut`. 400 `mfa_code_invalid` (also for a replayed code or a used recovery code); 429 when the lockout is reached (the pending session is revoked); 409 `mfa_not_pending` with a full session. Same rate limits as `login`. |
| GET | `/api/admin/auth/mfa` | `{enabled, enabled_at, recovery_codes_remaining, required}` |
| POST | `/api/admin/auth/mfa/setup` | Full session or pending `enrol` session. → `{secret, otpauth_uri}`: a new key (not active until confirmed; replaces an unconfirmed one). 409 `mfa_already_enabled` |
| POST | `/api/admin/auth/mfa/confirm` | Full or pending `enrol` session. `{"code"}` from the new key → `{recovery_codes: [10], session}`; ends every other session of the account. From a pending session it also issues the full session (`session` set, new cookies). 400 `mfa_code_invalid`, 409 `mfa_setup_missing` / `mfa_already_enabled` |
| POST | `/api/admin/auth/mfa/recovery-codes` | `{"code"}` (current TOTP code; recovery codes are not accepted) → `{recovery_codes}`; the old set stops working. 400 `mfa_code_invalid`, 409 `mfa_not_enabled` |
| POST | `/api/admin/auth/mfa/disable` | `{"password","code"}` → 204; ends the account's other sessions. 400 `invalid_credentials` / `mfa_code_invalid`; 409 `mfa_policy_required` while `ADMIN_MFA_REQUIRED=true` |
| POST | `/api/admin/auth/logout` | Revokes the current session (also a pending one), clears cookies → 204 |
| POST | `/api/admin/auth/logout-all` | Revokes **all** sessions of the current admin → `{"sessions_revoked": n}` |
| GET | `/api/admin/auth/sessions` | Active sessions: `id, created_at, last_seen_at, expires_at, user_agent, current` |
| GET | `/api/admin/auth/me` | `{"user": {..., "role", "mfa_enabled"}, "expires_at": ...}`; open to every staff role (also `logout`, `logout-all`, `sessions` and the `mfa` routes) |

Every other `/api/admin/*` route requires a **full** session cookie (401; a pending session gets 401
`mfa_required` or `mfa_enrolment_required`, and with `ADMIN_MFA_REQUIRED=true` so does a full session of
an account without TOTP). `POST`/`PATCH`/`DELETE` additionally
require `X-CSRF-Token: <acs_csrf cookie value>` (403 `csrf_failed`) and a same-site `Origin` when one is sent.
Sessions expire after `SESSION_TTL_HOURS` (absolute) or `SESSION_IDLE_MINUTES` without activity.
Admin responses are `Cache-Control: no-store`.

## Admin: dashboard, audit, system, retention

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/admin/dashboard/stats` | totals, new, last 7/30 days, open pipeline, won/lost, `by_status`, `by_service`, `by_inquiry_type`, `by_locale`, pending AI actions, recent activity |
| GET | `/api/admin/audit` | Paginated audit search → `{items,total,page,page_size}`. Query: `action`, `action_prefix` (e.g. `lead.`), `entity_type`, `entity_id`, `actor` (substring), `created_from`, `created_to`, `page`, `page_size` ≤ 200 |
| GET | `/api/admin/system/status` | environment, AI provider, e-mail enabled, retention, integration flags (never secrets) |
| GET | `/api/admin/retention` | Preview: `lead_retention_days`, `audit_retention_days`, `leads_due`, `audit_entries_due`, `lead_cutoff`, `audit_cutoff`, `advisor_retention_days`, `advisor_assessments_due`, `team_configuration_retention_days`, `team_configurations_due`. Changes nothing. |
| POST | `/api/admin/retention/run` | Body must be `{"confirm": true}` (else 422). Deletes expired leads/notes (readiness and team leads use their own retention), old audit entries, expired unlinked advisor assessments, saved team configurations and expired saved assessment results; audited as `retention.run` → `{"leads_deleted","audit_entries_deleted","advisor_assessments_deleted","team_configurations_deleted","assessment_results_deleted"}` |

## Admin: leads

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/admin/leads` | Query: `status`, `service`, `inquiry_type`, `locale` (`bg`/`en`), `ams_level` (`essential`/`managed`/`advanced`), `ams_readiness` (`ready`/`needs_preparation`/`not_ready`/`unknown`; the stored AI Managed triage, see [AI_MANAGED_SERVICES_V2.md](AI_MANAGED_SERVICES_V2.md)), `q` (name/company/e-mail, ≤ 100), `created_from`, `created_to` (ISO 8601), `sort` = `newest`/`oldest`, `page`, `page_size` ≤ 100. Items include `locale`, `ams_level` and `ams_readiness`. |
| GET | `/api/admin/leads/{id}` | Full lead incl. consents, quote fields, `submitted_service`, `locale`, `ai_managed` details (or `null`), notes, linked `advisor_assessment` (or `null`). Audited as `lead.viewed` (once per admin per 15 min). |
| PATCH | `/api/admin/leads/{id}` | `{"status"?, "service"?, "expected_status"?}` — at least one of status/service. Row-locked; with `expected_status` a stale update returns 409 `status_conflict`. Audits `lead.status_changed` / `lead.service_changed` with `from`/`to`. `submitted_service` is never changed. |
| POST | `/api/admin/leads/{id}/notes` | `{"body": "..."}` (1–4000) → 201, audited |
| DELETE | `/api/admin/leads/{id}` | GDPR erasure (lead + notes) → 204; audit keeps only id + reason |
| GET | `/api/admin/leads/{id}/audit` | Lead history |
| POST | `/api/admin/leads/{id}/ai/triage` | Read-only AI suggestion (mock provider by default); audited |
| GET | `/api/admin/leads/{id}/readiness-report` | PDF of a readiness submission (404 for other leads) |
| GET | `/api/admin/leads/{id}/team-report` | PDF plan of an AI team consultation (404 for other leads) |

## Admin: engineering opportunity, proposals and SOW drafts

Admins only (editors and viewers get 403); CSRF on every write; every change is audited on the lead
(`opportunity.saved`, `proposal.created`, `proposal.version_added`, `proposal.<action>`) with field
names and statuses only. Nothing here sends e-mail, syncs a CRM or changes the lead's consents. See
[OPPORTUNITY_WORKFLOW.md](OPPORTUNITY_WORKFLOW.md).

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/admin/leads/{id}/opportunity` | The record, or defaults (`exists: false`, `revision: 0`), with `source` (lead source, inquiry type, submitted service, `workshop_key`, `linked` assessments) |
| PUT | `/api/admin/leads/{id}/opportunity` | Create/replace with `expected_revision` (0 to create; stale → 409 `opportunity_stale`). A qualification decision and a recommendation each need a rationale; stakeholders need `stakeholders_confirmed: true` and `provided_in` |
| GET | `/api/admin/leads/{id}/proposals` | Proposal and SOW drafts with version metadata and the latest version's content and review findings |
| POST | `/api/admin/leads/{id}/proposals` | `{"kind": "proposal"\|"sow", "title", "generate"?: true, "content"?}` → 201. `generate` assembles a first draft from the record (`origin: generated_draft`, commercial terms are placeholders) |
| GET | `/api/admin/leads/{id}/proposals/{proposal_id}` | One proposal |
| GET | `/api/admin/leads/{id}/proposals/{proposal_id}/versions/{number}` | One immutable version with its findings |
| POST | `/api/admin/leads/{id}/proposals/{proposal_id}/versions` | `{"expected_revision", "content", "change_note"}`; only in `draft` or `rejected` (a rejected proposal returns to `draft`), otherwise 409 `proposal_closed` |
| POST | `/api/admin/leads/{id}/proposals/{proposal_id}/transition` | `{"action": "submit"\|"approve"\|"reject"\|"reopen"\|"withdraw", "expected_revision", "note"?, "acknowledge_warnings"?}`. Approval refuses blocking findings (422 `proposal_incomplete`) and unacknowledged warnings (422 `warnings_unacknowledged`); reject and withdraw need a note. Approval is not a signature |
| GET | `/api/admin/leads/{id}/proposals/{proposal_id}/diff` | `?from=&to=`: the differences between two versions, grouped as price, date, scope and internal |
| POST | `/api/admin/leads/{id}/proposals/{proposal_id}/revise` | `{"expected_revision"}` → 201, a draft that will replace an approved proposal. 409 `proposal_not_approved`, `revision_exists`, `revision_newer`. 404 while `PROPOSAL_DOCUMENTS_ENABLED` is off, like the next one |
| GET | `/api/admin/leads/{id}/proposals/{proposal_id}/document` | `?version=&audience=client\|internal&locale=`: the version as a PDF; the client's file has no staff notes. 422 `document_too_large` |

## Admin: service catalogue

Editing, preview and publishing of the catalogue working copy. Model and lifecycle:
[DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) → "Service catalogue".

* **Authentication:** the existing staff session and CSRF rules apply.
* **Roles** (`admin_users.role`, set with `python -m app.cli set-role`). A role that does not allow an
  action answers 403 `forbidden_role`.
  * `viewer` reads.
  * `editor` also creates entries and saves drafts.
  * `admin` also publishes, archives and restores.
  * Every route outside the catalogue and the session endpoints requires `admin`.
* **Optimistic locking:** writes to an existing entry need `If-Match: "<revision>"`, the value of
  the `ETag` of the last read. A missing header answers 428 `precondition_required`; a stale
  revision answers 412 `revision_conflict`, with the current `ETag`.
* **Content rules:** every text is plain text. HTML tags, HTML entities, Markdown links,
  `javascript:`, `data:` and `vbscript:` URLs, control characters and bidirectional or zero-width
  characters are rejected (422 `validation_error`; field `type` = `markup` or `control_chars`).
* **Field errors** carry the full path, e.g. `translations.en.summary`, `capabilities.2.bg.title`,
  `related.0`, `service.primary_domain`.
* **Audit:** every write is audited: `catalogue.entity_created`, `_updated` (changed areas only, never
  texts), `_published`, `_archived`, `_restored`.
* Responses are `no-store`.

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| GET | `/api/admin/catalogue/entities` | viewer | `{items,total,page,page_size}`; filters `type` (`domain`/`service`), `status`, `offering_type`, `domain` (key), `q` (name, slug or key; ≤ 100); `page`, `page_size` ≤ 100. Items: `id, type, key, status, offering_type, domain, name_bg, name_en, revision, published_revision, has_unpublished_changes, updated_at, published_at`. |
| GET | `/api/admin/catalogue/options` | viewer | the caller's `role`, domains and services for pickers, and `free_lead_categories` |
| POST | `/api/admin/catalogue/entities` | editor | `{key, offering_type, primary_domain?, lead_category?, name_bg, name_en}` → 201 draft. A `service` needs a primary domain and an unused lead category (`ServiceKey` except `other`). Assessments and workshops have no lead category. Domains cannot be created (fixed taxonomy). 409 `key_taken`. |
| GET | `/api/admin/catalogue/entities/{entity_id}` | viewer | Working copy: `translations{bg,en}` (`slug, name, short_name, summary, body, cta_label, seo_title, seo_description`), `capabilities[]` and `deliverables[]` (each item `{bg:{title,body}, en:{title,body}}`), `related[]` (keys), `service{…}` or `domain{code, band, icon, contact_service, families[]}`, `status, revision, published_revision, has_unpublished_changes`, and the caller's `permissions` (`edit`, `publish`, `archive`, `restore`). `ETag: "<revision>"`. |
| PATCH | `/api/admin/catalogue/entities/{entity_id}` | editor | Domains may also send `families`: the full ordered list of `{key, delivery_status, services[], via[], bg{name, summary, prerequisite}, en{…}}`. `key` is the local key (`[a-z][a-z0-9_]*`); a new key creates a family, a family left out is archived (it is excluded from snapshots and revived if its key comes back). Field errors look like `families.2.en.name`, `families.0.services.1`, `families.1.key` (`duplicate_key`). Publishing a domain needs a name and summary for every family in both locales, and a prerequisite for planned families. Saves the whole working copy (the body shape of the GET, minus read-only fields; lists are replaced in order). Drafts may be incomplete. The revision increases only when something changed. Archived entries → 409 `invalid_transition`; a slug in use → 422 `slug_taken`. The public API is unaffected until publishing. |
| GET | `/api/admin/catalogue/entities/{entity_id}/checks` | viewer | `{publishable, errors[{field,message,type}]}`: what blocks publishing |
| GET | `/api/admin/catalogue/entities/{entity_id}/preview` | viewer | The public detail (`?locale=bg\|en`) the working copy would have after publishing; 422 `catalogue_incomplete` with field errors if it could not be published |
| POST | `/api/admin/catalogue/entities/{entity_id}/publish` | admin | Publishes the working copy. Both locales must be complete: name, slug, summary, body and SEO texts; a short name for services; a CTA for domains; every list item; SEO title ≤ 60 (domains) or ≤ 70 (services); SEO description 120–160 (domains) or 70–175 (services). Otherwise 422 `catalogue_incomplete` with field errors. Archived → 409 `invalid_transition`. |
| POST | `/api/admin/catalogue/entities/{entity_id}/archive` | admin | Withdraws a service, assessment or workshop from the public API; 409 `domain_archive_not_allowed` for domains |
| POST | `/api/admin/catalogue/entities/{entity_id}/restore` | admin | Archived → draft (publish again to make it public) |
| DELETE | `/api/admin/catalogue/entities/{entity_id}` | admin | Deletes a service, assessment or workshop that was **never published** (status draft, no `first_published_at`) and that nothing links to → 204, audited `catalogue.entity_deleted`. Otherwise 409 `invalid_transition` (published, once published, or a domain) or `entity_referenced` (linked as related, from a family, or as a domain's contact service). Needs `If-Match`. The `delete` permission appears in `permissions` only when allowed. |
| GET | `/api/admin/catalogue/entities/{entity_id}/history` | viewer | The entry's audit entries, newest first (≤ 50) |

## Admin: staff and roles

Administrators only (`editor`/`viewer` → 403 `forbidden_role`). Accounts are still created with the
CLI; this API only changes roles. Responses are `no-store`.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/admin/staff` | `[{id, email, full_name, role, is_active, last_login_at, is_self}]`, sorted by e-mail (no password data) |
| PATCH | `/api/admin/staff/{user_id}` | `{"role": "admin" \| "editor" \| "viewer"}`. Revokes the person's sessions (the new rights apply immediately), audited `admin.role_changed` with the acting admin. 409 `own_role` for one's own account, 409 `last_admin` when it would leave no active administrator, 404 `staff_not_found`. |

## Admin: AI action approvals

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/admin/ai/actions?status=PENDING` | Proposed agent actions |
| POST | `/api/admin/ai/actions/{id}/decision` | `{"decision": "approve" \| "reject", "comment"?}`; 409 `already_decided` |

## AI operations (staff-only scaffold)

Design, isolation and RBAC: [AI_OPERATIONS_PORTAL.md](AI_OPERATIONS_PORTAL.md).

* **Authentication:** every route requires the admin session (401). Writes also require
  `X-CSRF-Token` (403 `csrf_failed`).
* **Membership:** routes under `/organizations/{org}` resolve the caller's membership. With no
  membership, the answer is 404 `ops_not_found`, the same as for a missing organisation.
* **Permissions:** a member without the permission gets 403 `ops_forbidden`. Writes to a suspended
  organisation get 403 `ops_suspended`.
* **Responses** are `no-store`.

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/api/ops/organizations` | session | the caller's organisations with their role |
| GET | `/api/ops/organizations/{organization_id}` | `org.read` | overview: organisation, role, permissions, workspace count, agents by status, `telemetry.connected=false` |
| GET | `/api/ops/organizations/{organization_id}/workspaces` | `workspaces.read` | workspaces |
| POST | `/api/ops/organizations/{organization_id}/workspaces` | `workspaces.write` | create a workspace → 201; 409 `ops_conflict` |
| GET | `/api/ops/organizations/{organization_id}/agents` | `agents.read` | agent registry; query `workspace_id`, `status` |
| POST | `/api/ops/organizations/{organization_id}/agents` | `agents.write` | register an agent → 201. 404 if the workspace belongs to another organisation; 422 for secret-like text or invalid identifiers; 409 duplicate key |
| PATCH | `/api/ops/organizations/{organization_id}/agents/{agent_id}` | `agents.write` | update name, status, provider, model, version, purpose; audited |
| GET | `/api/ops/organizations/{organization_id}/members` | `members.read` | members with role |
| POST | `/api/ops/organizations/{organization_id}/members` | `members.write` + rank rule | add an existing staff user by e-mail → 201. 404 `ops_user_unknown`; 409 when already a member |
| PATCH | `/api/ops/organizations/{organization_id}/members/{membership_id}` | `members.write` + rank rule | change a role. 409 `ops_last_owner` |
| DELETE | `/api/ops/organizations/{organization_id}/members/{membership_id}` | `members.write` + rank rule | remove a member → 204. 409 `ops_last_owner` |
| GET | `/api/ops/organizations/{organization_id}/audit` | `audit.read` | this organisation's `ops.*` audit entries (`limit` ≤ 200) |

## AI operations platform (staff-only)

See [AI_OPERATIONS_PORTAL.md](AI_OPERATIONS_PORTAL.md), [AI_OBSERVABILITY.md](AI_OBSERVABILITY.md) and [AI_OPERATIONS_RUNBOOK.md](AI_OPERATIONS_RUNBOOK.md). Every route binds the request to the organisation under row-level security; a switched-off module (`OPS_MODULES`) answers 404; writes in a suspended organisation answer 403 `ops_suspended`.

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/api/ops/organizations/{organization_id}/agents/{agent_id}/versions` | `registry.read` | versions of an agent, newest first (summary, no prompt) |
| POST | `/api/ops/organizations/{organization_id}/agents/{agent_id}/versions` | `registry.write` | create a draft → 201: `{content: {prompt_template, provider?, model?, parameters?, tools?}, change_reason, based_on_id?}` or `{rollback_of_id, change_reason}`. 422 for secret-like text, unknown parameter keys, links or code fields in tools, a write tool without `requires_approval` |
| GET | `/api/ops/organizations/{organization_id}/versions/{version_id}` | `registry.read` | full version with `content_hash`, `integrity_ok` (hash re-verified), `evidence_simulated` |
| PATCH | `/api/ops/organizations/{organization_id}/versions/{version_id}` | `registry.write` | edit a draft; 409 `ops_version_locked` otherwise |
| POST | `/api/ops/organizations/{organization_id}/versions/{version_id}/submit` | `registry.write` | draft → in_review |
| POST | `/api/ops/organizations/{organization_id}/versions/{version_id}/review` | `registry.approve` | `{decision: approve|request_changes, note?, evaluation_run_id?}`. 403 when the author approves a sensitive version; 409 `ops_evaluation_required` for production without a run of this version; approving retires the previous approved version |
| POST | `/api/ops/organizations/{organization_id}/versions/{version_id}/retire` | `registry.approve` | approved → retired |
| GET | `/api/ops/organizations/{organization_id}/versions/{version_id}/diff/{other_id}` | `registry.read` | field changes and a unified prompt diff (same agent only) |
| GET | `/api/ops/organizations/{organization_id}/agents/{agent_id}/datasets` | `evals.read` | dataset versions of an agent |
| POST | `/api/ops/organizations/{organization_id}/agents/{agent_id}/datasets` | `evals.write` | new dataset version (draft) with cases → 201 |
| POST | `/api/ops/organizations/{organization_id}/agents/{agent_id}/datasets/templates/{template}` | `evals.write` | new dataset version from a predefined synthetic template (`support_basics`) |
| GET | `/api/ops/organizations/{organization_id}/datasets/{dataset_id}` | `evals.read` | dataset with its cases |
| POST | `/api/ops/organizations/{organization_id}/datasets/{dataset_id}/cases` | `evals.write` | add a case to a draft; 409 `ops_dataset_locked` |
| POST | `/api/ops/organizations/{organization_id}/datasets/{dataset_id}/lock` | `evals.write` | lock the version (needs ≥ 1 case) |
| POST | `/api/ops/organizations/{organization_id}/datasets/{dataset_id}/runs` | `evals.write` | `{agent_version_id}` → run with results; runner `deterministic_simulated`, `simulated: true`, no model call. 409 `ops_dataset_not_locked` |
| GET | `/api/ops/organizations/{organization_id}/eval-runs` | `evals.read` | runs; query `agent_version_id`, `dataset_id` |
| GET | `/api/ops/organizations/{organization_id}/eval-runs/{run_id}` | `evals.read` | run with per-case results and assertion outcomes |
| GET | `/api/ops/organizations/{organization_id}/eval-runs/{run_id}/compare/{other_id}` | `evals.read` | regressions, fixes, unchanged; same dataset version only |
| PUT | `/api/ops/organizations/{organization_id}/eval-results/{result_id}/label` | `evals.label` | `{label: pass|fail|needs_review|null}` |
| POST | `/api/ops/organizations/{organization_id}/observability/import` | `observability.write` | `{records: [...]}` ≤ 200 execution metadata records (no content fields) → `{batch_id, received, inserted, duplicates}`; idempotent by `external_id` |
| POST | `/api/ops/organizations/{organization_id}/observability/synthetic` | `observability.write` | deterministic synthetic records, demo organisations only (409 `ops_not_demo`) |
| GET | `/api/ops/organizations/{organization_id}/observability/summary` | `observability.read` | `days` ≤ 365, `group_by` agent|workspace → runs, error rate, categories, tokens, estimated cost per currency, `missing_rate_runs`, `freshness.live=false` |
| GET | `/api/ops/organizations/{organization_id}/observability/evaluation` | `observability.read` | budget states (month to date) and threshold rules, evaluated on request; nothing is notified |
| GET | `/api/ops/organizations/{organization_id}/rate-cards` | `observability.read` | versioned rate cards |
| POST | `/api/ops/organizations/{organization_id}/rate-cards` | `observability.write` | add a rate card version (with its source note) → 201; 409 duplicate version |
| GET | `/api/ops/organizations/{organization_id}/budgets` | `observability.read` | budgets |
| POST | `/api/ops/organizations/{organization_id}/budgets` | `observability.write` | add a budget → 201 |
| GET | `/api/ops/organizations/{organization_id}/threshold-rules` | `observability.read` | threshold rules |
| POST | `/api/ops/organizations/{organization_id}/threshold-rules` | `observability.write` | add a rule (`error_rate_percent`, `avg_duration_ms`, `tokens`, `estimated_cost`) → 201 |
| GET | `/api/ops/organizations/{organization_id}/retention` | `observability.read` | retention of execution records and evaluation results (defaults 90 / 365 days) |
| PUT | `/api/ops/organizations/{organization_id}/retention` | `observability.write` | `{runs_days 7–730, eval_results_days 30–1095}` |
| GET | `/api/ops/organizations/{organization_id}/incidents` | `incidents.read` | incidents, newest first; query `status`; each with `allowed_transitions` for the caller |
| POST | `/api/ops/organizations/{organization_id}/incidents` | `incidents.write` | record an incident → 201 (`title`, `severity`, `impact`, `agent_id?`, `owner_user_id?` (a member), `client_summary?`, `note?`) |
| GET | `/api/ops/organizations/{organization_id}/incidents/{incident_id}` | `incidents.read` | incident with its append-only timeline |
| PATCH | `/api/ops/organizations/{organization_id}/incidents/{incident_id}` | `incidents.write` | `expected_version` + severity, owner, client summary, rollback version; 409 `ops_stale` |
| POST | `/api/ops/organizations/{organization_id}/incidents/{incident_id}/transition` | per step | `{to, expected_version, note?}`: write steps need `incidents.write`, `reviewed` needs `incidents.review`; resolved/reviewed need a note; 409 `ops_transition` / `ops_stale`; suspended → 403 |
| POST | `/api/ops/organizations/{organization_id}/incidents/{incident_id}/notes` | `incidents.write` | `{body, kind: note|evidence}` plain text (markup and secrets refused) → 204 |
| GET | `/api/ops/organizations/{organization_id}/changes` | `changes.read` | changes with `allowed_transitions` |
| POST | `/api/ops/organizations/{organization_id}/changes` | `changes.write` | propose a change for an agent version → 201 |
| GET | `/api/ops/organizations/{organization_id}/changes/{change_id}` | `changes.read` | change with timeline and `evidence_simulated` |
| POST | `/api/ops/organizations/{organization_id}/changes/{change_id}/transition` | per step | `{to, expected_version, note?, evaluation_run_id?, release_note?}`: human_approval needs a run of the change's version; approved/rejected need `changes.approve` and a person other than the author; approved needs the registry version approved; released needs a release note (recorded, nothing deployed) |
| POST | `/api/ops/organizations/{organization_id}/changes/{change_id}/notes` | `changes.write` | plain-text note or evidence → 204 |
| GET | `/api/ops/organizations/{organization_id}/reports` | `reports.read` | monthly reports, newest first; module `reports` (off by default, 404) |
| POST | `/api/ops/organizations/{organization_id}/reports` | `reports.write` | `{period: YYYY-MM, inputs}` → 201, or the open draft (200); 409 `ops_report_approved`, 422 `ops_report_future`, `ops_report_outside`, `ops_report_reviews` |
| GET | `/api/ops/organizations/{organization_id}/reports/{report_id}` | `reports.read` | one version with its inputs, payload and `late_records` |
| PUT | `/api/ops/organizations/{organization_id}/reports/{report_id}` | `reports.write` | `{expected_version, inputs}`; drafts only (409 `ops_report_locked`, `ops_stale`) |
| POST | `/api/ops/organizations/{organization_id}/reports/{report_id}/regenerate` | `reports.write` | `{expected_version}` reads the records again; the same facts change nothing |
| POST | `/api/ops/organizations/{organization_id}/reports/{report_id}/approve` | `reports.approve` | `{expected_version}`; 409 `ops_report_month_open`, `ops_report_outdated`, `ops_stale` |
| POST | `/api/ops/organizations/{organization_id}/reports/{report_id}/correction` | `reports.write` | `{reason}` → the next version as a draft |
| GET | `/api/ops/organizations/{organization_id}/portal-users` | `portal_users.read` | client accounts (404 while `CLIENT_PORTAL_ENABLED` is off) |
| POST | `/api/ops/organizations/{organization_id}/portal-users` | `portal_users.write` | invite a client user → 201 with a one-time `/portal/activate#<token>` path; 409 `ops_demo_portal` for demo organisations |
| POST | `/api/ops/organizations/{organization_id}/portal-users/{user_id}/recovery` | `portal_users.write` | one-time recovery link (resets password and second factor) |
| POST | `/api/ops/organizations/{organization_id}/portal-users/{user_id}/disable` | `portal_users.write` | disable and revoke sessions |

## Admin: legal compliance

Staff-only (administrator session, CSRF on writes). See [LEGAL_COMPLIANCE_REMEDIATION_2026-11-10.md](LEGAL_COMPLIANCE_REMEDIATION_2026-11-10.md).

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/admin/compliance/versions` | version id, kind and lawyer-review status of every legal document |
| GET | `/api/admin/compliance/withdrawals` | withdrawal requests, newest first; `open_only=true` for the open ones |
| POST | `/api/admin/compliance/withdrawals/{request_id}/decide` | `{status: refund_review\|refunded\|closed, note?, refund_reference?, refund_amount_minor?}`; `refunded` needs the Stripe refund reference and amount entered by hand — nothing is refunded by the system; 409 once closed |
| GET | `/api/admin/compliance/data-requests` | data-subject requests with a `deadline` block (`state`: on_track, due_soon, overdue, closed; received, base, extended and effective due dates); filters `kind`, `status` |
| POST | `/api/admin/compliance/data-requests/{request_id}/handle` | `{action: done\|reject\|execute_deletion, note?, stripe_checked?}`; `execute_deletion` deletes the account, or anonymises it when billing or accounting records exist. It fails closed: 409 `subscription_active` or `billing_state_open` while the local billing state is not final (see docs/LEGAL_RETENTION.md), 409 `stripe_check_required` when a Stripe customer exists and `stripe_checked` is not true |
| POST | `/api/admin/compliance/data-requests/{request_id}/extend` | `{months: 1\|2, reason (10–500), notified?}`: a staff decision to extend the working due date, once; 409 when closed or already extended; audited. Never automatic |
| POST | `/api/admin/compliance/data-requests/{request_id}/extension-notified` | records that the person was told about the extension (idempotent; 409 without an extension); audited |
| POST | `/api/admin/compliance/leads/{lead_id}/marketing-consent/withdraw` | → 204, idempotent; the consent history is kept |
| GET | `/api/admin/compliance/leads/{lead_id}/consent-history` | acknowledgements, consents and withdrawals with the version of each text |
| GET | `/api/admin/compliance/withdrawals/{request_id}` | one request with the statement, the account e-mail, the contract reference and the audit trail |
| GET | `/api/admin/compliance/data-requests/{request_id}` | one request with the message, the account e-mail, `deletion_blockers` (what stands in the way of a deletion now), `stripe_attestation_required` and the audit trail |
| POST | `/api/admin/compliance/leads/{lead_id}/marketing-withdrawal-link` | for a campaign: `{url}` with an opaque token in the fragment (`?locale=bg\|en`); 409 `no_marketing_consent` if the inquiry gave none. Stable, carries no lead id or personal data, stored only as a hash |

## Customer accounts (off by default)

Only while `CUSTOMER_ACCOUNTS_ENABLED=true` (404 otherwise). See [CUSTOMER_ACCOUNTS.md](CUSTOMER_ACCOUNTS.md). Cookies `acs_account_session` / `acs_account_csrf`; signed-in changes need `X-CSRF-Token`. Routes that send e-mail answer 503 `email_unavailable` without a provider, and 429 with `Retry-After` over the shared limit.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/accounts/register` | `{email, password, display_name?, locale, privacy_acknowledged, marketing_consent?}` → always 202 |
| POST | `/api/accounts/verification/resend` | `{email, locale}` → always 202 |
| POST | `/api/accounts/verification/confirm` | `{token}` → 204; 400 `token_invalid` |
| POST | `/api/accounts/login` | `{email, password}` → profile, sets cookies; 401 `invalid_credentials`, 403 `email_not_verified` after a correct password |
| POST | `/api/accounts/logout` | closes this session → 204 |
| POST | `/api/accounts/password/forgot` | `{email, locale}` → always 202 |
| POST | `/api/accounts/password/reset` | `{token, password}` → 204, closes every session; 400 `token_invalid` |
| POST | `/api/accounts/password/change` | `{current_password, new_password}` → 204, closes other sessions |
| GET | `/api/accounts/me` | profile |
| PATCH | `/api/accounts/me` | `{display_name?, locale?, marketing_consent?}` → profile |
| GET | `/api/accounts/data/export` | the account holder's own data as a JSON download; no password or token hashes |
| POST | `/api/accounts/data/requests` | `{kind: deletion\|correction\|restriction\|objection, message?}` → 202 `{reference, status: "open", created}`; a repeat of an open request returns the same reference. An administrator carries out deletion; accounting records are kept where the law requires |
| GET | `/api/accounts/data/requests` | this account's requests |
| GET | `/api/accounts/sessions` | active sessions of this account |
| POST | `/api/accounts/sessions/revoke-others` | → 204 |
| DELETE | `/api/accounts/sessions/{session_id}` | → 204; 404 for another account's session |

## Advisor Workspace (off by default)

Only while `ADVISOR_WORKSPACE_ENABLED=true` and accounts are on (404 otherwise). See [ADVISOR_WORKSPACE.md](ADVISOR_WORKSPACE.md). Needs the customer session; answers are `no-store`. 403 `feature_not_in_plan` or `quota_exceeded` when the plan doesn't allow it.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/workspace/demo` | fixed synthetic data |
| GET | `/api/workspace/plans` | plans, features and limits; only approved prices |
| GET | `/api/workspace/me` | plan, rights, limits and this month's usage |
| GET | `/api/workspace/projects` | own projects |
| POST | `/api/workspace/projects` | `{name}` → 201 |
| PATCH | `/api/workspace/projects/{project_id}` | `{name}` |
| DELETE | `/api/workspace/projects/{project_id}` | → 204 |
| GET | `/api/workspace/projects/{project_id}/versions` | history, without full results |
| POST | `/api/workspace/projects/{project_id}/versions` | needs `Idempotency-Key`; `{engine, inputs…}` or `{parent_number, clarification}` → 201 |
| GET | `/api/workspace/projects/{project_id}/versions/{number}` | one version; a locked result has only a preview |
| GET | `/api/workspace/projects/{project_id}/compare` | `?left=&right=`; needs `compare` |
| GET | `/api/workspace/projects/{project_id}/versions/{number}/export` | `?format=markdown\|json` |
| POST | `/api/workspace/billing/sandbox/plan` | `{plan}` → 204; only with `BILLING_PROVIDER=sandbox`, never in production |

## Billing (Stripe test mode, off by default)

Only with `BILLING_PROVIDER=stripe` and the workspace on (404 otherwise). See [STRIPE_BILLING.md](STRIPE_BILLING.md).

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/billing/offers` | approved offers `[{key, kind, category: saas_subscription\|managed_service\|one_time_service, plan, interval, currency, amount_minor, requires_scope}]`; a `project_deposit` offer can never be approved ([BILLING_SANDBOX_MATRIX.md](BILLING_SANDBOX_MATRIX.md)) |
| GET | `/api/billing/status` | subscriptions and purchases of this workspace |
| POST | `/api/billing/checkout` | `{offer, locale, acceptance}` → `{url, reused}`. `acceptance` is required: `{terms, subscription_terms, order_acceptance, privacy, customer_kind, early_start?, early_start_version?}` with the version ids of docs/LEGAL_COMPLIANCE_REMEDIATION_2026-11-10.md; 422 without it, 409 `terms_version_changed` when a version is not the current one, 409 `subscription_exists`, `scope_not_confirmed`, `offer_unavailable` |
| POST | `/api/billing/portal` | `{locale}` → `{url}`; billing owner only, otherwise 404 |
| POST | `/api/billing/stripe/webhook` | Stripe only; needs a valid `Stripe-Signature` |
| GET | `/api/billing/contracts` | purchases of this workspace a withdrawal can name, each with the system's first reading of the withdrawal period. The four withdrawal routes do NOT count against the shared per-workspace request limit; they have dedicated limits (429 with `Retry-After`) |
| POST | `/api/billing/withdrawals/preview` | `{ref}` → summary (customer kind, concluded date, period end, `eligibility`, `existing_reference`); 404 for another workspace's purchase |
| POST | `/api/billing/withdrawals` | `{ref, statement, locale, confirmed}` → 201 `{reference, status, eligibility, created}`; 422 `confirmation_required` unless `confirmed`; a repeat returns 200 with the open request. Records the statement and queues the confirmation e-mail; never refunds |
| GET | `/api/billing/withdrawals` | this workspace's withdrawal requests |

## Client zone (off by default)

Only with the workspace on (404 otherwise). Customer session; `X-Workspace` chooses a workspace the account belongs to. Roles: `owner`, `billing`, `member`. See [INVOICING.md](INVOICING.md).

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/zone/overview` | plan, usage and real counts only |
| GET | `/api/zone/billing-profile` | owner, billing |
| PUT | `/api/zone/billing-profile` | owner, billing; affects future documents only |
| GET | `/api/zone/documents` | owner, billing |
| GET | `/api/zone/documents/export` | CSV; owner, billing |
| GET | `/api/zone/documents/{document_id}/download` | issued documents; owner, billing |
| GET | `/api/zone/members` | everyone in the workspace |
| PATCH | `/api/zone/members/{account_id}` | owner |
| DELETE | `/api/zone/members/{account_id}` | owner |
| POST | `/api/zone/invitations` | owner; `{email, role}` → one-time token |
| POST | `/api/zone/invitations/accept` | `{token}`; only for the invited e-mail |
| GET | `/api/zone/memberships` | workspaces of this account |
| GET | `/api/zone/support` | requests of this workspace |
| POST | `/api/zone/support` | `{kind, subject, message}` |

## Client portal (read-only, off by default)

Only while `CLIENT_PORTAL_ENABLED=true` (404 otherwise). Separate client identities, cookies `acs_portal_session` / `acs_portal_csrf`; the organisation always comes from the session. See [CLIENT_PORTAL.md](CLIENT_PORTAL.md).

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/portal/activate` | `{token, password}` → `{otpauth_uri, secret}` (enrolment); 400 `portal_token_invalid`, 422 weak password |
| POST | `/api/portal/activate/confirm` | `{token, code}` → 204; activates the account and consumes the token |
| POST | `/api/portal/recover` | `{token, password}` → new TOTP enrolment; revokes sessions |
| POST | `/api/portal/recover/confirm` | `{token, code}` → 204 |
| POST | `/api/portal/login` | `{email, password}` → session cookie (second factor pending); one 401 `portal_invalid_login` for every failure; lockout after 5 failures |
| POST | `/api/portal/login/mfa` | `{code}` + CSRF → session verified; replayed codes refused |
| POST | `/api/portal/logout` | CSRF → 204 |
| GET | `/api/portal/me` | e-mail, name, organisation name |
| GET | `/api/portal/dashboard` | agents by status, open incidents, evaluation count, `telemetry.connected=false` |
| GET | `/api/portal/reports` | approved and superseded monthly reports of the client's own organisation; 404 while the module `reports` is off |
| GET | `/api/portal/reports/{period}/versions/{version}` | one version; a draft answers 404 |
| GET | `/api/portal/agents` | name, status, environment, approved version number (no prompt or tools) |
| GET | `/api/portal/evaluations` | run summaries with `simulated` |
| GET | `/api/portal/incidents` | number, title, severity, impact, status, dates, client summary (no internal notes) |
| GET | `/api/portal/incidents/{number}` | incident with its status history |

## Executed example

`scripts/demo-lead-flow.ps1` performs the complete path (invalid submit → valid submit → PostgreSQL row →
anonymous 401 → login → find/view → status change without CSRF (403) → with CSRF (200) → stale update (409) →
audit trail via API and SQL) against the running stack. See the recorded output in
[IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## Site statistics

Anonymous, cookieless page views and clicks (see [ANALYTICS.md](ANALYTICS.md)). Off until `ANALYTICS_ENABLED=true`.

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/public/analytics` | Body `{"events": [{"type": "view" \| "click" \| "tool", "path", "locale", "label"?, "target"?, "referrer"?}]}` (1–20 events). Always answers `{"enabled": bool}`; nothing is stored while the feature is off, for Do Not Track / Global Privacy Control, robots, signed-in staff and paths that are not public pages. Rate limited per client (`ANALYTICS_RATE_LIMIT`) |
| GET | `/api/admin/analytics/summary` | Administrators. Query `days` 1–180 (default 30, Sofia time). Views, visits, clicks, daily series, top pages, top clicks (page, label, target), referrers, devices, languages and tool events |
| GET | `/api/admin/analytics/visits` | Administrators. Query `limit` ≤ 50. The latest visits of today as anonymous paths: the pages one visitor opened and what they clicked, in order |

## Control panel

What the owner needs to see, with the source of every figure (see [CONTROL_PANEL.md](CONTROL_PANEL.md)). Read only.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/admin/control/business` | Administrators. Query `from`, `to` (days in Sofia, at most 366; default the last 30). Figures with `basis`, `value`, `counted`, `of` and `status` (`no_source` when nothing can be counted), the cohort of the period, quotations by version, missing data |
| GET | `/api/admin/control/business.csv` | Administrators. The same as CSV: no personal data, formula-safe, audited |
| GET | `/api/admin/control/technical` | Every staff role. Optional parts (on or off) and the last stored report of `site-check` |
