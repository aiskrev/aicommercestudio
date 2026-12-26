import type { ServiceKey } from "@/content/types";
import type { DemoKey } from "@/lib/demo-slugs";
import type { DomainKey } from "@/lib/domains";
import { SCENARIOS, type ScenarioKey } from "@/lib/reference";

/**
 * The step between a service and its tools: which demonstration and which reference scenario show the approach. Both are
 * labelled examples with invented data, never client work.
 */
export interface Examples {
  demos: readonly DemoKey[];
  scenarios: readonly ScenarioKey[];
}

export const SERVICE_EXAMPLES: Record<ServiceKey, Examples> = {
  maintenance: { demos: ["inventory_warning"], scenarios: ["platform_reliability"] },
  seo: { demos: ["product_description"], scenarios: ["catalog_enrichment"] },
  ai_tools: { demos: ["product_description", "support_routing"], scenarios: ["ai_support_handoff"] },
  automation: { demos: ["crm_automation", "support_routing"], scenarios: ["ai_invoice_workflow"] },
  analytics: { demos: ["inventory_warning"], scenarios: ["data_pipeline"] },
  integrations: { demos: ["order_workflow"], scenarios: ["commerce_erp_sync", "hybrid_integration"] },
  ai_agents: { demos: ["lead_qualification", "human_approval"], scenarios: ["multi_agent_service"] },
  audit: { demos: [], scenarios: ["platform_reliability", "observability_otel"] },
  ai_managed: { demos: ["human_approval"], scenarios: ["ai_operations", "finops_ai_costs"] },
  business_websites: { demos: ["quotation_drafting", "lead_qualification"], scenarios: [] },
  store_development: { demos: ["order_workflow", "product_description"], scenarios: ["commerce_erp_sync"] },
  portals_web_apps: { demos: ["quotation_drafting"], scenarios: ["identity_secrets"] },
  payments_subscriptions: { demos: ["order_workflow"], scenarios: [] },
  security_performance: { demos: [], scenarios: ["identity_secrets", "observability_otel"] },
  integration_care: { demos: ["crm_automation"], scenarios: ["hybrid_integration", "commerce_erp_sync"] },
};

/** Domains without a scenario of their own: the closest ones. */
const CLOSEST: Partial<Record<DomainKey, readonly ScenarioKey[]>> = {
  ai_strategy: ["ai_invoice_workflow", "document_intelligence"],
  advisory_enablement: ["cloud_migration", "rag_policy_assistant"],
};
const MAX_SCENARIOS = 3;

/** Scenarios that name the domain first come first. */
export function domainExamples(domain: DomainKey): Examples {
  const own = SCENARIOS.filter((item) => item.domains.includes(domain)).sort((a, b) => a.domains.indexOf(domain) - b.domains.indexOf(domain));
  return { demos: [], scenarios: own.length > 0 ? own.slice(0, MAX_SCENARIOS).map((item) => item.key) : (CLOSEST[domain] ?? []) };
}
