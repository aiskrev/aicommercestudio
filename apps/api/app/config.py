"""Application settings loaded from environment variables (12-factor style)."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import make_url

from app import legal, release_gates

_WEAK_SECRET_MARKERS = ("change-me", "changeme", "secret", "password", "example")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore", case_sensitive=False)

    app_env: Literal["development", "test", "production"] = "development"
    app_name: str = "A.I. Commerce Studio API"
    log_level: str = "INFO"

    database_url: str = "postgresql+psycopg://acs:acs@localhost:5433/acs"

    # Required: there is intentionally no default secret.
    secret_key: str = Field(min_length=32)
    cors_origins: str = "http://localhost:3000"
    cookie_secure: bool | None = None
    session_cookie_name: str = "acs_session"
    csrf_cookie_name: str = "acs_csrf"
    session_ttl_hours: int = Field(default=8, ge=1, le=72)
    # Sessions without activity for this long are revoked (absolute TTL still applies).
    session_idle_minutes: int = Field(default=60, ge=5, le=24 * 60)
    # Persistent account lockout after consecutive failed logins.
    login_lockout_threshold: int = Field(default=5, ge=3, le=50)
    login_lockout_minutes: int = Field(default=15, ge=1, le=24 * 60)
    # Staff TOTP. Off by default so a deploy never locks anyone out; when on, every staff account
    # without a second factor must enrol right after the password, and MFA cannot be switched off.
    admin_mfa_required: bool = False
    # Where request counters live. "memory": per process, lost on restart (enough for the one-worker deployment).
    # "postgres": shared by every API process and kept across restarts (audit SEC-05); needed when WEB_CONCURRENCY > 1.
    rate_limit_backend: Literal["memory", "postgres"] = "memory"
    trust_proxy_headers: bool = True
    enable_api_docs: bool | None = None
    # Result file of the host self-check (infra/deploy/acs-selfcheck), mounted read-only on the server.
    # When set, /api/health/ready adds "host": ok | degraded | stale | unknown (no details).
    host_selfcheck_file: str | None = None
    max_request_body_bytes: int = 64 * 1024

    contact_rate_limit: int = Field(default=5, ge=1)
    contact_rate_window_seconds: int = Field(default=600, ge=1)
    # Backstop across all clients (per window) in case per-IP limits are bypassed via spoofed headers.
    contact_global_rate_limit: int = Field(default=60, ge=1)
    # Interactive demonstrations (docs/AI_DEMONSTRATIONS.md): public, stateless, deterministic; limited per address.
    demo_rate_limit: int = Field(default=30, ge=1)
    demo_global_rate_limit: int = Field(default=600, ge=1)
    demo_rate_window_seconds: int = Field(default=600, ge=1)
    # The three demonstrations with branches (app/demos/flows.py): off by default; while off their route answers 404.
    demo_flows_enabled: bool = False
    login_rate_limit: int = Field(default=10, ge=1)
    login_rate_window_seconds: int = Field(default=900, ge=1)
    form_token_min_seconds: int = Field(default=3, ge=0)
    form_token_max_age_seconds: int = Field(default=7200, ge=60)

    lead_retention_days: int = Field(default=730, ge=30)
    audit_retention_days: int = Field(default=1095, ge=30)
    # Versions of the texts the web shows; the default is the registry (app/legal_versions.json), so what is recorded
    # with a consent is the version of the displayed text. An environment value is ignored (see the validator below).
    privacy_notice_version: str = legal.version("privacy")
    marketing_consent_version: str = legal.version("marketing_consent")
    # Customer accounts whose e-mail was never confirmed are deleted after this many days.
    account_unverified_days: int = Field(default=30, ge=7, le=365)

    admin_bootstrap_email: str | None = None
    admin_bootstrap_password: str | None = None
    admin_bootstrap_name: str = "Администратор"
    seed_sample_data: bool = False

    ai_provider: Literal["mock", "anthropic"] = "mock"
    anthropic_api_key: str | None = None
    anthropic_model: str = "claude-opus-5-5"
    anthropic_timeout_seconds: float = 30.0

    # AI Business Automation Advisor (public, anonymous).
    advisor_rate_limit: int = Field(default=5, ge=1)
    advisor_rate_window_seconds: int = Field(default=3600, ge=1)
    advisor_global_rate_limit: int = Field(default=120, ge=1)
    # Per-attempt timeout for the AI provider; at most one retry (~2× worst case).
    advisor_timeout_seconds: float = Field(default=45.0, ge=5, le=120)
    # Spending guard: at most this many AI-provider assessments per UTC day (0 = no cap). Beyond it the
    # advisor answers with the demo engine, labelled as such. In memory, per API instance.
    advisor_ai_daily_limit: int = Field(default=0, ge=0)
    # Unlinked assessments are deleted after this many days; linked ones follow the lead.
    advisor_retention_days: int = Field(default=30, ge=1, le=365)

    # AI Readiness Assessment: anonymous PDF reports (CPU-bound, so rate-limited) and submissions.
    readiness_report_rate_limit: int = Field(default=10, ge=1)
    readiness_report_rate_window_seconds: int = Field(default=600, ge=1)
    readiness_report_global_rate_limit: int = Field(default=300, ge=1)
    # Leads created from the assessment are deleted after this many days without activity
    # (shorter than LEAD_RETENTION_DAYS; whichever applies first wins).
    readiness_retention_days: int = Field(default=365, ge=30, le=3650)

    # AI team configurator: cost estimates, PDF reports, saved configurations and consultations.
    # Optional path to an alternative cost assumptions document (default: app/team/pricing/2026-10.1.json).
    team_cost_assumptions_file: str | None = None
    team_estimate_rate_limit: int = Field(default=60, ge=1)
    team_report_rate_limit: int = Field(default=10, ge=1)
    team_save_rate_limit: int = Field(default=10, ge=1)
    team_lookup_rate_limit: int = Field(default=30, ge=1)
    team_rate_window_seconds: int = Field(default=600, ge=1)
    team_global_rate_limit: int = Field(default=600, ge=1)
    # Public service catalogue (read-only, cacheable): per client address and across all clients.
    catalogue_rate_limit: int = Field(default=120, ge=1)
    catalogue_global_rate_limit: int = Field(default=3000, ge=1)
    catalogue_rate_window_seconds: int = Field(default=60, ge=1)
    # Saved configurations without a consultation request are deleted after this many days;
    # those attached to a lead follow the lead (and READINESS-style shorter retention below).
    team_configuration_retention_days: int = Field(default=90, ge=1, le=730)
    # Leads created from the configurator are deleted after this many days without activity.
    team_lead_retention_days: int = Field(default=365, ge=30, le=3650)

    # Assessment engine (app/assessments): scoring, opt-in saved results, lookup and deletion.
    assessment_rate_limit: int = Field(default=30, ge=1)
    assessment_save_rate_limit: int = Field(default=10, ge=1)
    assessment_lookup_rate_limit: int = Field(default=30, ge=1)
    # Report generation (PDF/JSON) per client and window; separate from lookups because PDFs cost CPU.
    assessment_report_rate_limit: int = Field(default=10, ge=1)
    assessment_rate_window_seconds: int = Field(default=600, ge=1)
    assessment_global_rate_limit: int = Field(default=600, ge=1)
    # Saved results are deleted after this many days (or earlier by the visitor with the link token).
    assessment_retention_days: int = Field(default=90, ge=1, le=365)
    # Serve definitions with status "preview" (staging and tests). Off in production: unfinished
    # assessments stay "Coming soon" on the website and are not reachable through the API.
    assessments_preview_enabled: bool = False

    # AI operations platform modules that are switched on (comma-separated). A module that is off has no
    # routes (404) and is not shown in the staff UI. Telemetry ingestion and report uploads do not exist.
    # "reports" (monthly value reports, docs/VALUE_REPORT.md) is left out until the owner switches it on.
    ops_modules: str = "registry,evaluations,observability,incidents,changes"
    # Read-only client portal (separate client identities with MFA). Off unless explicitly approved for
    # release; its routes answer 404 while off.
    client_portal_enabled: bool = False
    # Client portal sessions: absolute lifetime and idle timeout.
    portal_session_hours: int = Field(default=8, ge=1, le=24)
    portal_session_idle_minutes: int = Field(default=30, ge=5, le=240)
    portal_session_cookie_name: str = "acs_portal_session"
    portal_csrf_cookie_name: str = "acs_portal_csrf"
    portal_invitation_hours: int = Field(default=72, ge=1, le=336)

    # Advisor Workspace (docs/ADVISOR_WORKSPACE.md). Not released: production refuses to start with it on.
    advisor_workspace_enabled: bool = False
    billing_provider: Literal["disabled", "sandbox", "stripe"] = "disabled"
    # Test mode only for now: a live key is refused in every environment (docs/STRIPE_BILLING.md).
    stripe_secret_key: str | None = None
    stripe_webhook_secret: str | None = None
    stripe_live_allowed: bool = False
    stripe_automatic_tax: bool = False
    # Days a past_due subscription keeps its plan while Stripe retries the payment.
    billing_grace_days: int = Field(default=7, ge=0, le=30)
    # Reserved per AI call. Providers don't report tokens here, so this is an upper estimate, not a price.
    workspace_ai_call_cost_micros: int = Field(default=500_000, ge=1)
    # Spending cap across all workspaces per month. 0 means no AI at all, never "no cap".
    workspace_ai_global_monthly_micros: int = Field(default=0, ge=0)
    # Accounting documents (docs/INVOICING.md). "none" issues nothing; "demo" is never a real document.
    invoicing_source: Literal["none", "demo"] = "none"
    invoicing_enforce_tax: bool = True
    # Set only from the accountant's answer. Empty means no retention date is written.
    accounting_retention_years: int | None = Field(default=None, ge=1, le=30)
    turnstile_secret_key: str | None = None
    # Site statistics (docs/ANALYTICS.md): cookieless and anonymous, off until the privacy notice describes it.
    analytics_enabled: bool = False
    analytics_retention_days: int = Field(default=180, ge=7, le=730)
    analytics_rate_limit: int = Field(default=240, ge=10)
    analytics_rate_window_seconds: int = Field(default=60, ge=10)
    # Project configurator (docs/PROJECT_CONFIGURATOR.md): off by default; while off its routes answer 404.
    project_configurator_enabled: bool = False
    configurator_review_rate_limit: int = Field(default=60, ge=1)
    configurator_global_rate_limit: int = Field(default=600, ge=1)
    configurator_rate_window_seconds: int = Field(default=600, ge=1)
    # Project brief (docs/PROJECT_BRIEF.md): tool results attached to an enquiry. Off by default.
    project_brief_enabled: bool = False
    # A consultation without a company (roadmap A08). Off keeps the public behaviour until the owner decides.
    contact_company_optional: bool = False
    # Three parts that exist only in the website (lib/site-flags.ts). The API reads the same names from the same .env
    # for one purpose: the list of optional parts in the control panel and its comparison with the site.
    own_projects_enabled: bool = False
    total_cost_enabled: bool = False
    care_guide_enabled: bool = False
    # Quote basket (docs/QUOTE_BASKET.md): off by default; while off its routes answer 404. Drafts expire.
    quote_basket_enabled: bool = False
    quote_basket_days: int = Field(default=30, ge=1, le=180)
    quote_basket_rate_limit: int = Field(default=120, ge=1)
    quote_basket_create_rate_limit: int = Field(default=10, ge=1)
    quote_basket_global_rate_limit: int = Field(default=1200, ge=1)
    quote_basket_rate_window_seconds: int = Field(default=600, ge=1)
    # Customer-facing quotations (docs/QUOTATIONS.md): off by default; while off its routes answer 404.
    quotations_enabled: bool = False
    quotation_view_rate_limit: int = Field(default=60, ge=1)
    quotation_decision_rate_limit: int = Field(default=10, ge=1)
    quotation_global_rate_limit: int = Field(default=600, ge=1)
    quotation_rate_window_seconds: int = Field(default=600, ge=1)
    # Statement of work, new versions of an approved proposal and PDF documents (docs/QUOTATIONS.md): off by default.
    # The document the client can download also needs QUOTATIONS_ENABLED.
    proposal_documents_enabled: bool = False
    quotation_document_rate_limit: int = Field(default=20, ge=1)
    # The daily work screen of the admin (docs/ADMIN_CRM.md): off by default; while off its routes answer 404.
    crm_today_enabled: bool = False
    # Working hours, time zone and public holidays; empty = app/crm/schedule.json. A wrong file stops the start-up.
    crm_schedule_file: str = ""
    # Commercial customer projects (docs/COMMERCIAL_PROJECTS.md): off by default; while off its routes answer 404.
    # The customer side also needs customer accounts.
    commercial_projects_enabled: bool = False
    # Scope changes with their effect on scope, price and time, answered by the customer. Off by default.
    project_changes_enabled: bool = False
    project_read_rate_limit: int = Field(default=120, ge=1)
    project_action_rate_limit: int = Field(default=30, ge=1)
    project_rate_window_seconds: int = Field(default=600, ge=1)
    # Project documents (docs/PROJECT_DOCUMENTS.md): off by default, each step behind its own flag. Documents
    # need projects; staff uploads need documents; customer uploads need staff uploads. Production also needs
    # the security review of uploads to be recorded (release_gates.PROJECT_UPLOAD_REVIEW_APPROVED).
    project_documents_enabled: bool = False
    project_uploads_enabled: bool = False
    project_client_uploads_enabled: bool = False
    # A directory outside every web root, owned by the API user (a Docker volume in compose).
    project_storage_dir: str = "/var/lib/acs/project-files"
    project_upload_max_bytes: int = Field(default=10 * 1024 * 1024, ge=1024, le=50 * 1024 * 1024)
    # Total stored bytes of one workspace (every version of every document, all its projects). A new file that would
    # go over is refused with 413 `workspace_quota_exceeded` (audit upload U-6; the owner sets the real figure).
    project_workspace_quota_bytes: int = Field(default=200 * 1024 * 1024, ge=1024 * 1024)
    project_documents_per_project: int = Field(default=100, ge=1)
    project_versions_per_document: int = Field(default=20, ge=1)
    # Nothing is downloadable by a customer until a scan result says "clean" (no scanner ships with the project).
    project_upload_require_scan: bool = True
    project_document_retention_days: int = Field(default=730, ge=30)
    project_download_rate_limit: int = Field(default=60, ge=1)
    project_upload_rate_limit: int = Field(default=20, ge=1)
    # E-mail about a customer's own project (docs/PROJECT_NOTIFICATIONS.md): off by default; queued in the existing
    # outbox and sent by `outbox-run` only through a configured provider. Needs projects and customer accounts, so
    # production also needs verified delivery.
    project_notifications_enabled: bool = False
    # Customer accounts (docs/CUSTOMER_ACCOUNTS.md). Off until a release review.
    customer_accounts_enabled: bool = False
    account_session_hours: int = Field(default=12, ge=1, le=72)
    account_session_idle_minutes: int = Field(default=120, ge=5, le=24 * 60)
    account_session_cookie_name: str = "acs_account_session"
    account_csrf_cookie_name: str = "acs_account_csrf"
    account_verify_token_hours: int = Field(default=24, ge=1, le=72)
    account_reset_token_hours: int = Field(default=1, ge=1, le=24)
    account_ip_rate_limit: int = Field(default=20, ge=1)
    account_email_rate_limit: int = Field(default=5, ge=1)
    account_rate_window_seconds: int = Field(default=900, ge=60)
    # Owner attestation, set only after every item of docs/DNS_MAILBOX_VERIFICATION.md is checked with a date. Without
    # it a production start with accounts or billing on is refused (the acknowledgements depend on working mail).
    email_delivery_verified: bool = False
    # Audit SEC-02. In production the API process refuses to start unless it connects as the restricted role
    # `acs_app_api` (docs/SECURITY.md, H-1). This is the visible, temporary way back to the owner connection (set it in
    # .env, restart the API); the owner connection still refuses customer accounts and the client portal.
    allow_owner_database_role: bool = False
    # Rate limits of the legal workflows (app/accounts/limits.py: one shared PostgreSQL window, hashed keys, no IP
    # stored). Per authenticated account or workspace, not per IP. Technical limits, not business deadlines.
    # TEST STACK ONLY (docker-compose.legal-e2e.yml): raises the plan-based per-workspace request limit so a browser
    # test that reloads pages quickly is not throttled.
    # 0 = off. A production start refuses any other value.
    workspace_rate_limit_floor: int = Field(default=0, ge=0)
    # Working target for answering a data-subject request: N calendar months after receipt (docs/LEGAL_RETENTION.md).
    # An operational aid for staff, not a legal decision; the lawyer confirms the period.
    data_request_due_months: int = Field(default=1, ge=1, le=3)
    data_request_due_soon_days: int = Field(default=7, ge=1, le=30)
    legal_action_rate_limit: int = Field(default=5, ge=1)
    legal_action_rate_window_seconds: int = Field(default=3600, ge=60)
    legal_read_rate_limit: int = Field(default=60, ge=1)
    legal_read_rate_window_seconds: int = Field(default=3600, ge=60)
    staff_action_rate_limit: int = Field(default=60, ge=1)
    staff_action_rate_window_seconds: int = Field(default=600, ge=60)
    marketing_withdraw_rate_limit: int = Field(default=20, ge=1)
    marketing_withdraw_rate_window_seconds: int = Field(default=900, ge=60)
    # Retention of the legal workflow records (docs/LEGAL_RETENTION.md). None = not approved: nothing is deleted and,
    # when accounts or billing are switched on in production, the configuration is refused. The periods are NOT
    # set here: they need the lawyer's and the accountant's confirmation. Deletion also needs the switch below.
    withdrawal_retention_years: int | None = Field(default=None, ge=1, le=30)
    data_request_retention_years: int | None = Field(default=None, ge=1, le=30)
    legal_cleanup_enabled: bool = False
    # An open checkout younger than this blocks deleting the account (Checkout sessions expire well before).
    billing_open_checkout_block_hours: int = Field(default=48, ge=1, le=240)
    # "disabled": nothing is sent and sign-up is refused. "dev_file": .eml files, never in production.
    email_provider: Literal["disabled", "smtp", "dev_file"] = "disabled"
    email_dev_dir: str = "/tmp/acs-mail"  # noqa: S108 - development only
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_starttls: bool = True
    smtp_from: str | None = None
    lead_notification_email: str | None = None

    shopify_store_domain: str | None = None
    shopify_admin_api_token: str | None = None
    woocommerce_url: str | None = None
    woocommerce_consumer_key: str | None = None
    woocommerce_consumer_secret: str | None = None
    crm_provider: str | None = None
    automation_webhook_url: str | None = None
    seo_data_provider: str | None = None

    site_url: str = "http://localhost:3000"

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def secure_cookies(self) -> bool:
        if self.is_production:
            return True
        return bool(self.cookie_secure)

    @property
    def docs_enabled(self) -> bool:
        if self.enable_api_docs is None:
            return not self.is_production
        return self.enable_api_docs

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @property
    def email_enabled(self) -> bool:
        return bool(self.smtp_host and self.smtp_from and self.lead_notification_email)

    @field_validator("withdrawal_retention_years", "data_request_retention_years", mode="before")
    @classmethod
    def _empty_means_not_approved(cls, value: object) -> object:
        return None if value in ("", None) else value

    @model_validator(mode="after")
    def _recorded_versions_follow_the_registry(self) -> Settings:
        """The version stored with a consent must be the version of the text the web shows. A stale
        PRIVACY_NOTICE_VERSION or MARKETING_CONSENT_VERSION left in an .env file must not win over the registry."""
        self.privacy_notice_version = legal.version("privacy")
        self.marketing_consent_version = legal.version("marketing_consent")
        return self

    @model_validator(mode="after")
    def _stripe_test_mode_only(self) -> Settings:
        key = self.stripe_secret_key or ""
        if key.startswith(("sk_live", "rk_live")) and not self.stripe_live_allowed:
            raise ValueError("STRIPE_SECRET_KEY must be a test key until live activation is approved")
        return self

    @model_validator(mode="after")
    def _validate_production(self) -> Settings:
        if not self.is_production:
            return self
        problems: list[str] = []
        lowered = self.secret_key.lower()
        if any(marker in lowered for marker in _WEAK_SECRET_MARKERS):
            problems.append("SECRET_KEY looks like a placeholder")
        if "*" in self.cors_origins:
            problems.append("CORS_ORIGINS must not contain '*' in production")
        if self.cookie_secure is False:
            problems.append("COOKIE_SECURE=false is not allowed in production")
        if self.seed_sample_data:
            problems.append("SEED_SAMPLE_DATA must be false in production")
        if not self.site_url.startswith("https://"):
            problems.append("SITE_URL must use https:// in production")
        if any(not origin.startswith("https://") for origin in self.cors_origin_list):
            problems.append("CORS_ORIGINS must only contain https:// origins in production")
        if self.advisor_workspace_enabled:
            problems.append("ADVISOR_WORKSPACE_ENABLED is not released for production")
        if self.workspace_rate_limit_floor:
            problems.append("WORKSPACE_RATE_LIMIT_FLOOR is for the test stack only")
        if self.invoicing_source == "demo":
            problems.append("INVOICING_SOURCE=demo is not allowed in production")
        if self.billing_provider == "stripe":
            problems.append("BILLING_PROVIDER=stripe is not released for production")
        if self.billing_provider == "sandbox":
            problems.append("BILLING_PROVIDER=sandbox is not allowed in production")
        if self.email_provider == "dev_file":
            problems.append("EMAIL_PROVIDER=dev_file is not allowed in production")
        if self.commercial_projects_enabled and not self.customer_accounts_enabled:
            problems.append(
                "COMMERCIAL_PROJECTS_ENABLED needs customer accounts: customers reach their projects through them"
            )
        if self.project_notifications_enabled and not (
            self.commercial_projects_enabled and self.customer_accounts_enabled
        ):
            problems.append("PROJECT_NOTIFICATIONS_ENABLED needs COMMERCIAL_PROJECTS_ENABLED and customer accounts")
        if self.project_changes_enabled and not self.commercial_projects_enabled:
            problems.append("PROJECT_CHANGES_ENABLED needs COMMERCIAL_PROJECTS_ENABLED")
        if self.project_documents_enabled and not self.commercial_projects_enabled:
            problems.append("PROJECT_DOCUMENTS_ENABLED needs COMMERCIAL_PROJECTS_ENABLED")
        if self.project_uploads_enabled and not self.project_documents_enabled:
            problems.append("PROJECT_UPLOADS_ENABLED needs PROJECT_DOCUMENTS_ENABLED")
        if self.project_client_uploads_enabled and not self.project_uploads_enabled:
            problems.append("PROJECT_CLIENT_UPLOADS_ENABLED needs PROJECT_UPLOADS_ENABLED")
        if self.customer_accounts_enabled and not (self.email_provider == "smtp" and self.smtp_host and self.smtp_from):
            problems.append("CUSTOMER_ACCOUNTS_ENABLED needs a configured e-mail provider")
        if (self.customer_accounts_enabled or self.client_portal_enabled) and (
            make_url(self.database_url).username != "acs_app_api"
        ):
            problems.append("customer accounts and the client portal need the restricted database role")
        problems.extend(
            release_gates.open_blockers(
                customer_accounts_enabled=self.customer_accounts_enabled,
                project_configurator_enabled=self.project_configurator_enabled,
                quote_basket_enabled=self.quote_basket_enabled,
                project_brief_enabled=self.project_brief_enabled,
                quotations_enabled=self.quotations_enabled,
                project_uploads_enabled=self.project_uploads_enabled,
                project_changes_enabled=self.project_changes_enabled,
            )
        )
        if self.customer_accounts_enabled or self.billing_provider != "disabled":
            if not self.email_delivery_verified:
                problems.append(
                    "EMAIL_DELIVERY_VERIFIED is not set: mailbox, inbound and outbound delivery, SPF, DKIM and DMARC "
                    "must be checked first (docs/DNS_MAILBOX_VERIFICATION.md)"
                )
            if self.withdrawal_retention_years is None or self.data_request_retention_years is None:
                problems.append(
                    "WITHDRAWAL_RETENTION_YEARS and DATA_REQUEST_RETENTION_YEARS are not approved "
                    "(needs the lawyer and the accountant; docs/LEGAL_RETENTION.md)"
                )
            pending = legal.pending_review()
            if pending:
                problems.append(
                    "legal texts still pending lawyer review cannot back live contractual acceptance: "
                    + ", ".join(pending)
                )
        if problems:
            raise ValueError("Unsafe production configuration: " + "; ".join(problems))
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
