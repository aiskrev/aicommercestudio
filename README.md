# A.I. Commerce Studio — website, interactive tools and lead management

Bilingual (Bulgarian / English) marketing website and administration panel for an AI-powered
e-commerce engineering studio. It includes:

* fifteen interactive tools: the AI Business Automation Advisor, AI readiness assessment, Build your
  AI team, ROI calculator, Automation Opportunity Finder, AI Solution Builder, AI Agent Library and
  eight assessments (cloud and platform, DevOps delivery, observability and reliability, e-commerce
  architecture, data and integrations, AI governance, AI operations readiness, FinOps and AI costs);
* a short guide on the tools page that recommends which tool to start with;
* the AI Managed Services offering;
* a staff-only scaffold for the future AI Operations Portal (organisations, roles, agent registry).

Runs fully on `localhost` with Docker — no domain, hosting, paid AI model or Shopify credentials are
required.

Current verified state (code, branches, migrations, capability inventory):
[docs/PLATFORM_BASELINE_AUDIT.md](docs/PLATFORM_BASELINE_AUDIT.md).

| Part | Technology |
| --- | --- |
| Web (`apps/web`) | Next.js 16 (App Router, standalone), React 19, TypeScript 6, Tailwind CSS 4 |
| API (`apps/api`) | Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, Argon2 |
| Database | PostgreSQL 17 |
| Tests | Pytest, Vitest + Testing Library, Playwright, Ruff, ESLint, pip-audit, npm audit |
| Infra | Docker Compose (dev / test / production overrides), Caddy example for HTTPS |

## Quick start (Windows 11, PowerShell, Docker Desktop running)

```powershell
git clone https://github.com/aiskrev/aicommercestudio.git D:\Projects\AI-Commerce-Studio
cd D:\Projects\AI-Commerce-Studio
.\scripts\setup.ps1            # creates .env with random local secrets, prints the dev admin login
.\scripts\start.ps1            # builds and starts db + api + web, waits for health checks
```

- Website: http://localhost:3000 (redirects to http://localhost:3000/bg; English: http://localhost:3000/en)
- AI Managed Services: http://localhost:3000/bg/uslugi/ai-managed-services · http://localhost:3000/en/services/ai-managed-services
- Founder & CEO profile: http://localhost:3000/bg/za-nas/osnovatel · http://localhost:3000/en/about/founder (company contact details: `apps/web/src/lib/company.ts`)
- Admin: http://localhost:3000/admin (credentials are in `.env`: `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD`)
- API docs (development only): http://localhost:8000/api/docs

Full step-by-step instructions, troubleshooting and the non-Docker workflow: [docs/INSTALL_WINDOWS.md](docs/INSTALL_WINDOWS.md).

## Tests

```powershell
.\scripts\test.ps1             # API (pytest + ruff), web (typecheck + lint + unit), e2e (Playwright)
.\scripts\test.ps1 -Suite audit  # dependency vulnerability audit (pip-audit, npm audit)
.\scripts\lighthouse.ps1         # Lighthouse lab baseline (mobile + desktop, median of 3)
```

The same suites run in GitHub Actions on every pull request and push to `main`
(`.github/workflows/ci.yml`; weekly dependency audit in `audit.yml`). See [docs/TESTING.md](docs/TESTING.md).

The latest executed results are recorded in [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md).

## Repository layout

```
apps/api/        FastAPI backend, Alembic migrations (0001–0008), tests; CLI: seed, create-admin, set-password,
                 maintenance, purge-synthetic, ops-create-org, ops-seed-demo, ops-purge-demo
apps/api/scripts docs_sync.py (API docs check / openapi.json export), gen_team_vectors.py
apps/web/        Next.js site, tools and admin UI, unit tests; apps/web/e2e = Playwright suite + Lighthouse harness
infra/           production compose override, Caddy example, Linux backup script
scripts/         PowerShell helpers: setup, start, stop, test, backup-db, restore-db, demos
docs/            architecture, schema, API, security, testing, roadmap, business plan, status
docker-compose.yml, docker-compose.dev.yml, .env.example
```

## Documentation

Every file in `docs/` is listed here. `scripts/test.ps1` fails when one is missing.

**Start here**

| Document | Contents |
| --- | --- |
| [PLATFORM_BASELINE_AUDIT.md](docs/PLATFORM_BASELINE_AUDIT.md) | Verified state: branches, migrations, capability inventory, risks, doc contradictions |
| [IMPLEMENTATION_DEPENDENCIES_V2.md](docs/IMPLEMENTATION_DEPENDENCIES_V2.md) | Next-generation phases, dependencies and acceptance criteria |
| [IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) | What is done, latest executed test results, known limitations |
| [RELEASE_REPORT.md](docs/RELEASE_REPORT.md) | Release review: gates, fixes, performance, migration/deployment, verdict |
| [ROADMAP.md](docs/ROADMAP.md) | Next versions |
| [COMMERCIAL_EXPANSION_AUDIT.md](docs/COMMERCIAL_EXPANSION_AUDIT.md) | Commercial expansion baseline: inventory, identity boundaries, flags, target architecture, risks |
| [COMMERCIAL_EXPANSION_ROADMAP.md](docs/COMMERCIAL_EXPANSION_ROADMAP.md) | Commercial expansion phases, dependencies, data model, API and route plan, flags, migrations |
| [COMMERCIAL_EXPANSION_PROGRESS.md](docs/COMMERCIAL_EXPANSION_PROGRESS.md) | Commercial expansion phase statuses and checkpoints |
| [COMMERCIAL_EXPANSION_DECISIONS.md](docs/COMMERCIAL_EXPANSION_DECISIONS.md) | Commercial expansion decisions taken and decisions still pending with the owner |
| [PROJECT_CONFIGURATOR.md](docs/PROJECT_CONFIGURATOR.md) | Project configurator (off by default): model, rules, prices, human review, security, tests |
| [PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md) | Project brief (off by default): tool results the visitor attaches to an enquiry, contract, recalculation, exactly-once sending, CRM panel |
| [TOTAL_COST_AND_CARE_GUIDE.md](docs/TOTAL_COST_AND_CARE_GUIDE.md) | Total cost of a project with its support and the care plan guide (both off by default): rules, sources of the amounts, hand-over, tests |
| [QUOTE_BASKET.md](docs/QUOTE_BASKET.md) | Quote basket (off by default): server-side draft request, ownership by token, concurrency, expiry, storage, tests |
| [QUOTATIONS.md](docs/QUOTATIONS.md) | Quotations (off by default): configured enquiry to human-approved, client-facing offer; secret link, one answer, audit, gate |
| [ACCOUNTS_HARDENING.md](docs/ACCOUNTS_HARDENING.md) | Customer accounts verified against the programme list: matrix, gaps closed, quote requests by verified ownership, go-live prerequisites tested |
| [COMMERCIAL_PROJECTS.md](docs/COMMERCIAL_PROJECTS.md) | Commercial customer projects (off by default): lifecycle, roles, scope snapshot from the accepted quotation, customer and staff screens |
| [PROJECT_DOCUMENTS.md](docs/PROJECT_DOCUMENTS.md) | Project documents, uploads and approvals (off by default): versions, publication, private storage, file checks, approvals, retention, upload release gate |
| [VALUE_REPORT.md](docs/VALUE_REPORT.md) | Monthly value report for support (off by default): what every number carries, missing monitoring, approval, corrections, the labelled example |
| [PROJECT_NOTIFICATIONS.md](docs/PROJECT_NOTIFICATIONS.md) | E-mail about a customer's project (off by default): events, recipients, once-per-event outbox, retry, redaction, what is not sent |
| [ADMIN_CRM.md](docs/ADMIN_CRM.md) | Admin CRM on the existing admin: owner, follow-up tasks, overview of real counts, timeline, customer links, safe export |
| [BILLING_SANDBOX_MATRIX.md](docs/BILLING_SANDBOX_MATRIX.md) | Billing validation: the sandbox matrix mapped to tests (real sandbox blocked: no keys), the four kinds of sale, no deposit, no quote-to-price path |
| [AI_DEMONSTRATIONS.md](docs/AI_DEMONSTRATIONS.md) | Interactive AI demonstrations on simulated data: eight scenarios, six steps, the platform approval policy, no provider, notes that cannot steer |
| [OWN_PROJECTS.md](docs/OWN_PROJECTS.md) | Own projects at `/proekti` (off by default): publication rules, proofs, dates and sources, drafts |
| [COMMERCIAL_STAGING_RUNBOOK.md](docs/COMMERCIAL_STAGING_RUNBOOK.md) | Staging runbook, order of switching features on, Cloudflare and Hetzner checklists, release gates and rollback for the commercial expansion (a document: nothing was changed on any server) |
| [SECURITY_GDPR_REVIEW_COMMERCIAL.md](docs/SECURITY_GDPR_REVIEW_COMMERCIAL.md) | Security and GDPR review of the commercial expansion: data map, findings and fixes, export and erasure, retention jobs, what was not checked |
| [COMMERCIAL_RELEASE_REVIEW.md](docs/COMMERCIAL_RELEASE_REVIEW.md) | Release review of the commercial expansion: what was built, executed results, open gates, owner decisions, what was not verified, how to commit and deploy (stops at the approval gate) |
| [V5_SITE_AUDIT.md](docs/V5_SITE_AUDIT.md) | V5 redesign, phase 01 (Bulgarian): live-site crawl and feature matrix before the redesign (routes, links, flags, problems, recommendations) |
| [V5_VISUAL_DIRECTION.md](docs/V5_VISUAL_DIRECTION.md) | V5 visual direction (Bulgarian): principles, inspiration and what is not copied, colour, type, page compositions, mobile |
| [V5_DESIGN_SYSTEM.md](docs/V5_DESIGN_SYSTEM.md) | V5 design system (Bulgarian): new tokens, component classes and components added to the existing system; header, footer, motion, weight |
| [V5_LINK_AUDIT.md](docs/V5_LINK_AUDIT.md) | V5 navigation and link audit (Bulgarian): new menus, programmatic audit of every header, footer and page link, before/after counts, tests |
| [V5_PROGRESS.md](docs/V5_PROGRESS.md) | V5 programme progress per phase (Bulgarian): status, changed files, test results, remaining issues |
| [FUTURE_COMMERCE_PROGRESS.md](docs/FUTURE_COMMERCE_PROGRESS.md) | Future Commerce premium redesign (Bulgarian): checkpoint per phase — status, stack used, results |
| [FUTURE_COMMERCE_REDESIGN_REPORT.md](docs/FUTURE_COMMERCE_REDESIGN_REPORT.md) | Future Commerce report (Bulgarian): original problems, design-system extension, references and licence check, redesigned pages, navigation, interactive features, screenshots, tests, Lighthouse before/after, accessibility, limitations, files, deployment prerequisites |
| [V5_FINAL_IMPLEMENTATION_REPORT.md](docs/V5_FINAL_IMPLEMENTATION_REPORT.md) | V5 final report (Bulgarian): what changed, links, flags and blockers, pricing decisions, visual QA, accessibility, SEO, exact test results, deployment prerequisites |
| [COMMERCIAL_EXPANSION_FORENSIC_AUDIT.md](docs/COMMERCIAL_EXPANSION_FORENSIC_AUDIT.md) | Independent forensic audit of the 18-phase commercial expansion (Bulgarian): evidence, overstated claims, gaps, release decision NO_GO for activation |

**Security, performance and product audit (2026-11-12, Bulgarian)** — owner reports; start with the first

| Document | Contents |
| --- | --- |
| [SECURITY_AUDIT_FINAL.md](docs/SECURITY_AUDIT_FINAL.md) | Verified backlog of findings (severity P0–P3, evidence, status), controls checked, hypotheses refuted, what was not verified |
| [PENETRATION_TEST_REPORT.md](docs/PENETRATION_TEST_REPORT.md) | Authorised local penetration test: scope, method, 71 probes mapped to OWASP Top 10 and ASVS, results before and after, limits |
| [UI_UX_AUDIT.md](docs/UI_UX_AUDIT.md) | Review of the Future Commerce redesign: findings, what changed, what stays |
| [PERFORMANCE_BEFORE_AFTER.md](docs/PERFORMANCE_BEFORE_AFTER.md) | Independent Lighthouse measurements (simulated and applied throttling), LCP analysis, changes and honest result against the 2.5 s target |
| [FUNCTIONALITY_GAP_ANALYSIS.md](docs/FUNCTIONALITY_GAP_ANALYSIS.md) | Commercial features: state and release blockers; extra business features ranked by value, effort and cost |
| [IMPLEMENTATION_CHANGELOG.md](docs/IMPLEMENTATION_CHANGELOG.md) | Every change of the audit: commit, files, problem solved, test evidence, remaining risk, deployment notes |
| [TEST_RESULTS.md](docs/TEST_RESULTS.md) | Results of every test suite run on the final tree, with commands and failures |
| [PRODUCTION_RELEASE_CHECKLIST.md](docs/PRODUCTION_RELEASE_CHECKLIST.md) | What the next production release carries, approvals needed, checks, rollback, features that stay off |
| [PRODUCTION_VS_GITHUB_GAP_REPORT.md](docs/PRODUCTION_VS_GITHUB_GAP_REPORT.md) | Reconciliation of `main` and production (2026-11-13): deployed commit and image digests, migrations, flags, settings applied or not, feature table, plan |
| [FORENSIC_FULL_PLATFORM_AUDIT.md](docs/FORENSIC_FULL_PLATFORM_AUDIT.md) | Independent forensic audit of the whole platform (2026-11-14, Bulgarian): architecture diagrams, API and flag inventory, production Lighthouse, SEO, data inventory, documentation accuracy, scores |
| [FORENSIC_REQUIREMENT_TRACEABILITY.md](docs/FORENSIC_REQUIREMENT_TRACEABILITY.md) | Capability-by-capability matrix: claimed vs verified status, code, API, tests, production evidence, blockers |
| [FORENSIC_SECURITY_REVIEW.md](docs/FORENSIC_SECURITY_REVIEW.md) | OWASP-style findings (FS-01…FS-11), identity separation, uploads, AI, payments, supply chain, limits |
| [FORENSIC_UX_ACCESSIBILITY_REVIEW.md](docs/FORENSIC_UX_ACCESSIBILITY_REVIEW.md) | Live-site design, UX and accessibility review: what was and was not checked, findings A-01…A-05 |
| [FORENSIC_TEST_EVIDENCE.md](docs/FORENSIC_TEST_EVIDENCE.md) | Fresh test runs on main: commands, counts, environment, and what the numbers do not prove |
| [FORENSIC_PRODUCTION_DRIFT.md](docs/FORENSIC_PRODUCTION_DRIFT.md) | Local vs GitHub vs production: commits, image digests, migrations, infrastructure artefacts, drift |
| [FORENSIC_REMEDIATION_BACKLOG.md](docs/FORENSIC_REMEDIATION_BACKLOG.md) | Prioritised corrections (not applied): fix, regression test, effort, decision owner |
| [FORENSIC_RELEASE_DECISION.md](docs/FORENSIC_RELEASE_DECISION.md) | GO / CONDITIONAL_GO / NO_GO per question, readiness figures, top blockers, accuracy of earlier reporting |
| [SECURITY_AUDIT_2026_11_17.md](docs/SECURITY_AUDIT_2026_11_17.md) | Second security audit (2026-11-17): baseline, what was verified and fixed, what was not |
| [SECURITY_FINDINGS_REGISTER.md](docs/SECURITY_FINDINGS_REGISTER.md) | Findings SEC-01…SEC-12: severity, evidence, OWASP mapping, fix, tests, production status, remaining risk |
| [SECURITY_REMEDIATION_CHANGELOG.md](docs/SECURITY_REMEDIATION_CHANGELOG.md) | Per-fix root cause, files, impact, tests, compatibility, deployment, rollback |
| [SECURITY_TEST_EVIDENCE.md](docs/SECURITY_TEST_EVIDENCE.md) | Commands and results of the security-hardening branch, and what was not run |
| [SECURITY_RELEASE_DECISION.md](docs/SECURITY_RELEASE_DECISION.md) | GO / CONDITIONAL_GO / NO_GO per surface after the security audit, and owner blockers |
| [docs/audits/SECURITY_AUDIT_2026-11-18.md](docs/audits/SECURITY_AUDIT_2026-11-18.md) | Third security pass (2026-11-18): findings, remediation, test evidence, production verification, owner actions and release decision in `docs/audits/*-2026-11-18.md` |
| [docs/audits/TLS_HARDENING_2026-11-18.md](docs/audits/TLS_HARDENING_2026-11-18.md) | TLS finding (Cloudflare accepts TLS 1.0/1.1), evidence, the change for the owner, `scripts/verify-tls.sh`, origin and deployment plan (`docs/audits/*_2026-11-18.md`) |
| [SECURITY_QA_AUDIT_2026-12.md](docs/SECURITY_QA_AUDIT_2026-12.md) | Security and QA audit of the live site (2026-12-01, in Bulgarian): TLS, headers, DNS mail records, exposed paths, CORS, forms, dependencies, crawl of all 264 pages, axe, responsive, reduced motion, Lighthouse; findings SQ-01…SQ-23 and a prioritised fix list |
| [PRODUCTION_SECURITY_DRIFT.md](docs/PRODUCTION_SECURITY_DRIFT.md) | Repository vs production (read-only observation), what cannot be verified |
| [SUPPLY_CHAIN_AUDIT.md](docs/SUPPLY_CHAIN_AUDIT.md) | Actions, dependencies, images, Dependabot, SBOM: state and what remains |
| [DATABASE_SECURITY_REVIEW.md](docs/DATABASE_SECURITY_REVIEW.md) | Database roles, RLS (not FORCE), the mandatory restricted API role, owner checks |
| [CLOUDFLARE_SECURITY_CHECKLIST.md](docs/CLOUDFLARE_SECURITY_CHECKLIST.md) | Cloudflare/Caddy/trusted-proxy controls: what is verified and what only the owner can confirm |
| [UPLOAD_RELEASE_GATE_REVIEW.md](docs/UPLOAD_RELEASE_GATE_REVIEW.md) | File uploads: gate review, missing controls, conditions to switch on |
| [UPLOAD_SECURITY_PLAN.md](docs/UPLOAD_SECURITY_PLAN.md) | File upload: transport fix, existing controls, scanner, quarantine, backup and restore plan, order of switching on |
| [GITHUB_SETTINGS_PROPOSAL.md](docs/GITHUB_SETTINGS_PROPOSAL.md) | Repository settings proposed for approval: branch ruleset, Dependabot security updates, Actions policy |
| [OBSERVABILITY_PLAN.md](docs/OBSERVABILITY_PLAN.md) | Logging, health, alerts and dashboards within the current budget: what exists, gaps, proposal |

**Strategy and positioning**

| Document | Contents |
| --- | --- |
| [PLATFORM_VISION.md](docs/PLATFORM_VISION.md) | Next-generation positioning, product architecture, principles, outstanding decisions |
| [SERVICE_TAXONOMY.md](docs/SERVICE_TAXONOMY.md) | Ten service domains: names, slugs, families, deliverables, engagement models, status, SEO texts |
| [CONTENT_STRATEGY_BG_EN.md](docs/CONTENT_STRATEGY_BG_EN.md) | Voice, claims policy, keywords, page templates, navigation, roll-out phases (BG/EN) |
| [BG-LANGUAGE-STYLE-REVIEW.md](docs/BG-LANGUAGE-STYLE-REVIEW.md) | Bulgarian copy review 2026-11-10: voice, glossary, changes, coverage and open questions |
| [BG-FINAL-STYLE-PASS.md](docs/BG-FINAL-STYLE-PASS.md) | Final Bulgarian style pass: exact changes, terminology decisions, kept copy and validation |
| [INFORMATION_ARCHITECTURE_V2.md](docs/INFORMATION_ARCHITECTURE_V2.md) | Next IA: site map, mega-menu, mobile nav, breadcrumbs, recommendations, canonical/hreflang/indexability rules, route-by-route matrix, migration risks |
| [PRODUCT_MODULES.md](docs/PRODUCT_MODULES.md) | Product modules (foundation, public, staff, client portal): routes, code, API, status, relations |
| [SERVICE_CATALOGUE_ARCHITECTURE.md](docs/SERVICE_CATALOGUE_ARCHITECTURE.md) | Service catalogue design: conflicts with the current schema, model, lifecycle, locale policy, caching, migration and backfill plan (V1 slice implemented) |
| [DATABASE_SCHEMA_V2.md](docs/DATABASE_SCHEMA_V2.md) | Catalogue tables, constraints, indexes and roles; migration 0009 implements the V1 slice, the rest is planned |
| [API_ARCHITECTURE_V2.md](docs/API_ARCHITECTURE_V2.md) | Planned public and admin catalogue API: pagination, filtering, concurrency, caching, errors (not implemented) |

**Setup, architecture and operations**

| Document | Contents |
| --- | --- |
| [INSTALL_WINDOWS.md](docs/INSTALL_WINDOWS.md) | Prerequisites, setup, daily commands, troubleshooting |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, request flow, i18n, AI layer, decisions |
| [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | Tables, constraints, migrations, retention |
| [API_REFERENCE.md](docs/API_REFERENCE.md) | All endpoints (checked against the code); [`openapi.json`](docs/openapi.json) |
| [TESTING.md](docs/TESTING.md) | Test strategy and how to run every suite |
| [SECURITY.md](docs/SECURITY.md) | Threat model, controls, GDPR, production checklist |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Production deployment (prepared, not executed): proxy, DNS, secrets, backups, monitoring, rollback |
| [PERFORMANCE_BASELINE.md](docs/PERFORMANCE_BASELINE.md) | Lighthouse lab baseline and method |
| [VERIFICATION_REPORT.md](docs/VERIFICATION_REPORT.md) | Independent QA/security/DevOps review (2026-10-23) |

**Product areas**

| Document | Contents |
| --- | --- |
| [INFORMATION_ARCHITECTURE.md](docs/INFORMATION_ARCHITECTURE.md) | Current navigation, services, tools, conversion flows (v2 design: INFORMATION_ARCHITECTURE_V2.md) |
| [INTERNATIONALIZATION.md](docs/INTERNATIONALIZATION.md) | BG/EN URLs, switcher, cookie, translations, SEO, API and admin languages |
| [SEO_IMPLEMENTATION.md](docs/SEO_IMPLEMENTATION.md) | SEO checklist, keyword map (unverified), indexation rules, editorial guidelines |
| [AI_ADVISOR.md](docs/AI_ADVISOR.md) | AI Business Automation Advisor: flow, architecture, safety controls, retention, demo |
| [AI_ADVISOR_V2.md](docs/AI_ADVISOR_V2.md) | Advisor V2: versioned contract, enumerated context, deterministic insights with provenance, compatibility |
| [ASSESSMENT_PLATFORM_ARCHITECTURE.md](docs/ASSESSMENT_PLATFORM_ARCHITECTURE.md) | Deterministic assessment engine: definitions, scoring, rules, saved results, retention |
| [ENGINEERING_ASSESSMENTS.md](docs/ENGINEERING_ASSESSMENTS.md) | The eight engine assessments (cloud, DevOps, observability, e-commerce, data, AI governance, AI operations, FinOps): domains, rules, metrics evidence, roadmap |
| [ASSESSMENT_COVERAGE.md](docs/ASSESSMENT_COVERAGE.md) | Coverage matrix of the ten assessment tools: shared results layout, backend, UI, report, tests and missing capabilities |
| [REPORTS.md](docs/REPORTS.md) | Report documents: HTML view and PDF architecture, access by token, limits, optional consultation |
| [TOOLS_PLATFORM.md](docs/TOOLS_PLATFORM.md) | Tool registry, flags, shared UI, analytics, AI team model |
| [READINESS_REPORTS.md](docs/READINESS_REPORTS.md) | AI readiness: PDF report, submissions, admin view |
| [TEAM_CONFIGURATOR.md](docs/TEAM_CONFIGURATOR.md) | Build your AI team: costs, saved links, PDF plan, consultations |
| [ROI_AND_FINDER.md](docs/ROI_AND_FINDER.md) | ROI calculator and Automation Opportunity Finder: formulas and policy |
| [SOLUTION_BUILDER.md](docs/SOLUTION_BUILDER.md) | AI Solution Builder and AI Agent Library: 12 archetypes, composition rules, reference architecture, optional enquiry |
| [REFERENCE_CONTENT.md](docs/REFERENCE_CONTENT.md) | 20 fictional reference scenarios and 11 integration patterns with honest status; content governance |
| [AI_MANAGED_SERVICES.md](docs/AI_MANAGED_SERVICES.md) | AI Managed Services: page, packages, intake form, storage, admin, limits |
| [AI_MANAGED_SERVICES_V2.md](docs/AI_MANAGED_SERVICES_V2.md) | AI Managed Services v2: proposed service levels, current vs planned capability, qualification form, admin categorisation |
| [AI_MANAGED_SERVICES_PRICING.md](docs/AI_MANAGED_SERVICES_PRICING.md) | Internal, hypothetical pricing guidance (not published) |
| [AI_OPERATIONS_PORTAL.md](docs/AI_OPERATIONS_PORTAL.md) | Ops platform architecture: tenancy, RLS with a restricted role, RBAC, verified security properties, registry, evaluations, roadmap |
| [AI_OBSERVABILITY.md](docs/AI_OBSERVABILITY.md) | Bounded observability data model, costs with versioned rate cards, budgets, retention, future OpenTelemetry ingestion contract |
| [AI_OPERATIONS_RUNBOOK.md](docs/AI_OPERATIONS_RUNBOOK.md) | Incident and controlled change workflows (record management, no automation) |
| [CLIENT_PORTAL.md](docs/CLIENT_PORTAL.md) | Read-only client portal (off by default): identities, MFA, sessions, recovery, release prerequisites |
| [CUSTOMER_ACCOUNTS.md](docs/CUSTOMER_ACCOUNTS.md) | Customer accounts (off by default): registration, verification, recovery, sessions, e-mail outbox and shared rate limits |
| [ADVISOR_WORKSPACE.md](docs/ADVISOR_WORKSPACE.md) | Advisor Workspace (off, not released): plans, entitlements, quota policy, projects and versions |
| [STRIPE_BILLING.md](docs/STRIPE_BILLING.md) | Stripe in test mode: checkout, webhooks, access policy, reconciliation and live activation steps |
| [INVOICING.md](docs/INVOICING.md) | Who issues documents, snapshots, the retry queue and the tax gate; nothing real is issued yet |
| [ANALYTICS.md](docs/ANALYTICS.md) | Anonymous, cookieless site statistics: what is collected, what is not, the admin dashboard, how to switch it on, retention |
| [CONTROL_PANEL.md](docs/CONTROL_PANEL.md) | The owner's control panel: every figure and its source, roles, the check of the public site, the CSV export |
| [ACCOUNTS_GO_LIVE.md](docs/ACCOUNTS_GO_LIVE.md) | Steps to switch customer accounts on at the live site: Brevo, Turnstile, server `.env`, release, checks, rollback |
| [ACCOUNTS_RELEASE_CHECKLIST.md](docs/ACCOUNTS_RELEASE_CHECKLIST.md) | Gates G0–G7 and the order of switching on accounts, paid plans and billing (2026-11-10) |
| [SERVICES_DEMO_PLAN.md](docs/SERVICES_DEMO_PLAN.md) | Plan: demo of the services for free, paid for more; two tracks, stages, decisions for the owner |
| [PRICING.md](docs/PRICING.md) | Published indicative prices: Bulgarian and EU markets, the rule, where they appear, open checks |
| [LEGAL_COMPLIANCE_REMEDIATION_2026-11-10.md](docs/LEGAL_COMPLIANCE_REMEDIATION_2026-11-10.md) | Legal compliance remediation: issue-by-issue status, blockers, legal and accounting review packages, verification, commands |
| [legal-templates/](docs/legal-templates/) | Draft (not lawyer-reviewed) structure templates: maintenance / managed services agreement and Article 28 GDPR schedule |
| [LEGAL_SOURCES.md](docs/LEGAL_SOURCES.md) | Legal source package for the Bulgarian lawyer: official sources, what was verified and what was not, open questions |
| [LEGAL_RETENTION.md](docs/LEGAL_RETENTION.md) | Retention of withdrawal and data requests (no period approved), the deletion rules by billing state, Stripe-side data |
| [LEGAL_CONTENT_RELEASE.md](docs/LEGAL_CONTENT_RELEASE.md) | Draft, approved, published and accepted legal text revisions; hashes; how a legal text is released |
| [DNS_MAILBOX_VERIFICATION.md](docs/DNS_MAILBOX_VERIFICATION.md) | DNS and mailbox evidence, its limits, and the owner's verification checklist |
| [COOKIE_AUDIT.md](docs/COOKIE_AUDIT.md) | Cookie and browser-storage audit procedure and results, with the evidence class of every item |
| [ACCESSIBILITY.md](docs/ACCESSIBILITY.md) | Automated accessibility checks of the legal flows, results, and what still needs a manual review |
| [OWNER_DECISION_PRICE_SCHEDULE.md](docs/OWNER_DECISION_PRICE_SCHEDULE.md) | Owner decision record (not taken): one price list for Bulgarian and English pages, with the exact before/after amounts |
| [RELEASE_REVIEW_ACCOUNTS_BILLING.md](docs/RELEASE_REVIEW_ACCOUNTS_BILLING.md) | Release review: evidence, gaps, rollback and readiness by area |
| [OPPORTUNITY_WORKFLOW.md](docs/OPPORTUNITY_WORKFLOW.md) | Engineering opportunity record, proposal and SOW drafts, review checks, human approval, retention |
| [INTEGRATION_AUDIT_V2.md](docs/INTEGRATION_AUDIT_V2.md) | Integration and quality audit of the V2 platform: capability matrix, findings by severity, executed tests, launch blockers, V2 document map |
| [REDESIGN_AUDIT_V4.md](docs/REDESIGN_AUDIT_V4.md) | Public website redesign v4: audit, token and typography proposal, component mapping, owner decisions, phases and implementation report |
| [ADR_INDEX.md](docs/ADR_INDEX.md) | Index of the architecture decisions recorded across the design documents |
| [CLAUDE_IMPLEMENTATION_PROMPTS.md](docs/CLAUDE_IMPLEMENTATION_PROMPTS.md) | How implementation work is briefed to an AI coding agent; shipped prompt packages |
| [AI_OPERATIONS_ARCHITECTURE.md](docs/AI_OPERATIONS_ARCHITECTURE.md) | Earlier console concept (superseded by AI_OPERATIONS_PORTAL.md) |
| [BUSINESS_PLAN.md](docs/BUSINESS_PLAN.md) | Positioning, offer, commercial model (no invented figures) |

**Design**

| Document | Contents |
| --- | --- |
| [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Tokens, contrast, typography, components, motion, accessibility (current) |
| [MOTION_SYSTEM.md](docs/MOTION_SYSTEM.md) | Motion system ("Operational AI in motion"): tokens, scroll reveal, pointer layer, kinetic headline, scroll narrative, per-section behaviour, reduced motion, performance budget |
| [velora-upstream-audit.md](docs/audits/velora-upstream-audit.md) | Velora UI upstream, license, dependency and security audit; homepage source map |
| [VISUAL_DIRECTION_V3.md](docs/VISUAL_DIRECTION_V3.md) | Visual direction "Signal" (partly implemented) |
| [UI_AUDIT.md](docs/UI_AUDIT.md) | UI audit before the redesign (historical) |
| [UI_IMPLEMENTATION_REPORT.md](docs/UI_IMPLEMENTATION_REPORT.md) | First premium UI redesign (historical) |
| [UI_REDESIGN_REPORT.md](docs/UI_REDESIGN_REPORT.md) | Premium-editorial redesign (historical; merged as `831fe81`) |

**History and plans**

| Document | Contents |
| --- | --- |
| [PLATFORM_EXPANSION_PLAN.md](docs/PLATFORM_EXPANSION_PLAN.md) | Tools and portal expansion plan with phase checklist |
| [SAAS_EXPANSION_PLAN.md](docs/SAAS_EXPANSION_PLAN.md) | Plan for customer accounts, plans, usage and billing: status matrix, architecture, ADR-52, backlog and open decisions (design only) |
| [IMPLEMENTATION_REPORT.md](docs/IMPLEMENTATION_REPORT.md) | AI Managed Services + bilingual platform iteration (historical) |

## Important notes

- **No real business data is embedded.** Company details, contact e-mail/phone and legal texts are
  placeholders/drafts and must be completed and legally reviewed before publishing.
- Demo leads created in development are **synthetic** (`source = synthetic_seed`, `@example.com`
  addresses, messages prefixed with `[СИНТЕТИЧНИ ДАННИ]`).
- No e-mails are sent unless SMTP is configured; no AI provider is called unless
  `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` are set.
