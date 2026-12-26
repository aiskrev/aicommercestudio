import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { fill } from "@/core/content";
import { agentText, workflowText } from "@/core/generated/agent-library";
import { DEPLOYMENTS } from "@/core/generated/ai-team";
import {
  CAPABILITIES, COMPOSITION_RULES, type CompositionRule, INTEGRATION_CATEGORIES, OBJECTIVES, SENSITIVITIES, SOLUTION_MODEL_VERSION, SOLUTION_STEPS, SOLUTION_WORKFLOWS, STAGES, type SolutionConfig, WORKFLOW_CAPABILITY,
  allowedApprovals, architecture, assessComplexity, humanApprovalPoints, integrationRequirements, isComplete, minimumApproval, normaliseSolution, proposedAgents, redactionRequired, relatedServices, roadmap, securityConsiderations, stepIssues,
} from "@/core/generated/solution";
import { AddToEnquiry } from "@/features/enquiry/AddToEnquiry";
import { componentText, texts, toSolutionForm, withWorkflow } from "@/features/solution/model";
import { useApp } from "@/ui/app-context";
import { Bullets, Card, Choice, Disclosure, ErrorText, KeyValue, Notice, Screen, Section, Txt } from "@/ui/kit";
import { ResultFooter } from "@/ui/ResultFooter";
import { ServiceLinks } from "@/ui/ServiceLinks";
import { useDraft } from "@/ui/use-draft";
import { useBack, Wizard } from "@/ui/Wizard";
import { withProject } from "@/ui/with-project";

const isRule = (key: string): key is CompositionRule => (COMPOSITION_RULES as readonly string[]).includes(key);
const toggle = <T extends string>(list: T[], key: T) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

export default withProject(function Solution({ project, records }) {
  const { store, t, c, say } = useApp();
  const params = useLocalSearchParams<{ workflow?: string }>();
  const x = c.solution;
  const { value: form, update, settle } = useDraft(
    () => {
      const stored = toSolutionForm(records.solution?.draft);
      const workflow = SOLUTION_WORKFLOWS.find((w) => w === params.workflow);
      return workflow && !records.solution ? { step: 0, config: withWorkflow(stored.config, workflow) } : stored;
    },
    (value) => store.saveDraft(project.id, "solution", value),
  );
  const config = normaliseSolution(form.config);
  const complete = isComplete(config);
  const [done, setDone] = useState(Boolean(records.solution?.savedAt) && complete);
  const [tried, setTried] = useState(false);
  useBack(done, () => setDone(false));
  const go = (step: number) => {
    setTried(false);
    update((f) => ({ ...f, step }));
  };
  const change = (patch: (config: SolutionConfig) => Partial<SolutionConfig>) => update((f) => ({ ...f, config: normaliseSolution({ ...f.config, ...patch(f.config) }) }));
  const workflowTitle = (key: SolutionConfig["workflow"]) => (key ? workflowText(texts(c), key).title : "");
  const checkpoint = (key: keyof typeof c.team.checkpoints) => c.team.checkpoints[key].title;

  if (done && complete) {
    const r = x.result;
    const saved = Boolean(records.solution?.savedAt && records.solution.modelVersion === SOLUTION_MODEL_VERSION && JSON.stringify(toSolutionForm({ config: records.solution.inputs }).config) === JSON.stringify(toSolutionForm({ config }).config));
    const parts = architecture(config);
    const level = assessComplexity(config);
    const approvals = humanApprovalPoints(config);
    const requirements = integrationRequirements(config);
    const agentName = (key: Parameters<typeof agentText>[1]) => agentText(texts(c), key).name;
    const factor = (f: (typeof level.factors)[number]) => {
      const name = "capability" in f ? x.capabilities[f.capability].title : "integration" in f ? c.library.categories[f.integration].title : "sensitivity" in f ? x.security.sensitivity.options[f.sensitivity].title : "deployment" in f ? c.team.teamStep.deployment.options[f.deployment].title : "";
      return `${fill(r.factors[f.kind], { name })}: ${fill(r.pointsLabel, { points: f.points })}`;
    };
    const save = () => {
      settle();
      store.saveResult(project.id, "solution", { draft: { ...form, config }, inputs: config, result: { architecture: parts, complexity: level.band }, modelVersion: SOLUTION_MODEL_VERSION });
      say(t.common.saved);
    };
    return (
      <Screen testID="solution-result" footer={<ResultFooter saved={saved} onSave={save} onEdit={() => { setDone(false); go(0); }} />}>
        <Stack.Screen options={{ title: t.tools.items.solution.title }} />
        <Txt v="heading">{r.title}</Txt>
        <Notice>{x.designNotice}</Notice>
        <Card>
          <KeyValue label={x.steps.objective.title} value={x.objectives[config.objective!].title} />
          <KeyValue label={x.steps.workflow.title} value={workflowTitle(config.workflow)} />
          <KeyValue label={x.security.approval.label} value={checkpoint(config.approval!)} />
          <KeyValue label={r.complexityTitle} value={`${c.team.complexity[level.band]}, ${fill(r.pointsLabel, { points: level.points })}`} />
          <KeyValue label={r.kpiLabel} value={x.objectives[config.objective!].kpi} />
        </Card>
        <AddToEnquiry project={project} records={records} tool="solution" draft={form} />
        <Section title={r.diagramTitle} text={r.diagramNote}>
          {STAGES.filter((stage) => parts.some((p) => p.stage === stage)).map((stage, i) => (
            <Card key={stage}>
              <Txt v="label" tone="brand">{`${i + 1}. ${x.stages[stage]}`}</Txt>
              {parts.filter((p) => p.stage === stage).map((p) => {
                const text = componentText(c, p.key);
                return (
                  <Section key={p.key}>
                    <Txt v="label">{text.title}</Txt>
                    <Txt v="small" tone="secondary">{text.text}</Txt>
                    {p.access ? <Txt v="small" tone="muted">{x.toolAccess[p.access]}</Txt> : null}
                    {p.approval ? <Txt v="small" tone="warning">{x.approvalMarks[p.approval]}</Txt> : null}
                  </Section>
                );
              })}
            </Card>
          ))}
        </Section>
        <Section title={c.team.result.rolesTitle}>
          {proposedAgents(config).map(({ agent, reason }) => <Card key={agent}><Txt v="label">{agentName(agent)}</Txt><Txt v="small" tone="muted">{x.agentReasons[reason]}</Txt><Txt tone="secondary">{agentText(texts(c), agent).oversight}</Txt></Card>)}
        </Section>
        <Section title={r.approvalsTitle}>{approvals.length > 0 ? <Bullets items={approvals.map((p) => componentText(c, p.key).title)} /> : <Txt tone="secondary">{r.noApprovals}</Txt>}</Section>
        <Section title={r.integrationsTitle} text={requirements.length > 0 ? r.sandbox : r.noIntegrations}>
          {requirements.map((i) => <Card key={i.category}><Txt v="label">{c.library.categories[i.category].title}</Txt><Txt v="small" tone="secondary">{[x.toolAccess[i.access], r.auth[i.auth], i.gated ? r.gated : ""].filter(Boolean).join(". ")}</Txt></Card>)}
        </Section>
        <Section title={r.securityTitle}><Bullets items={[...securityConsiderations(config).map((k) => `${c.team.security.items[k].title}: ${c.team.security.items[k].text}`), ...(config.residency ? [r.residencyNote] : []), ...(config.redaction ? [r.redactionNote] : [])]} /></Section>
        <Section title={r.roadmapTitle}>
          {roadmap(config).map((p) => (
            <Card key={p.key}>
              <Txt v="label">{r.phases[p.key].title}</Txt>
              <Txt tone="secondary">{r.phases[p.key].text}</Txt>
              {p.agents.length > 0 ? <Txt v="small">{p.agents.map(agentName).join(", ")}</Txt> : null}
              <Txt v="small" tone="muted">{p.weeks ? fill(r.weeks, { min: p.weeks[0], max: p.weeks[1] }) : r.ongoing}</Txt>
            </Card>
          ))}
          <Txt v="small" tone="muted">{r.effortNote}</Txt>
        </Section>
        <ServiceLinks title={r.servicesTitle} keys={relatedServices(config)} />
        <Disclosure title={r.complexityTitle}><Bullets items={level.factors.map(factor)} /><Txt v="small" tone="muted">{r.complexityNote}</Txt></Disclosure>
        <Disclosure title={r.methodologyTitle}><Bullets items={r.methodology} /></Disclosure>
        <Txt v="small" tone="muted">{r.disclaimer}</Txt>
      </Screen>
    );
  }

  const key = SOLUTION_STEPS[form.step];
  const issues = stepIssues(config, key);
  const next = () => {
    setTried(true);
    if (issues.length > 0) return say(x.errors.summary);
    if (form.step < SOLUTION_STEPS.length - 1) return go(form.step + 1);
    const first = SOLUTION_STEPS.findIndex((s) => stepIssues(config, s).length > 0);
    if (first >= 0) return go(first);
    setDone(true);
  };
  const need = (field: "objective" | "workflow" | "capabilities" | "sensitivity" | "approval" | "deployment") => (tried && issues.includes(field) ? x.errors[field] : undefined);
  const rules = issues.filter(isRule);
  const minimum = minimumApproval(config);
  return (
    <>
      <Stack.Screen options={{ title: t.tools.items.solution.title }} />
      <Wizard testID="solution" step={form.step} total={SOLUTION_STEPS.length} title={x.steps[key].title} text={x.steps[key].description} onBack={form.step > 0 ? () => go(form.step - 1) : undefined} onNext={next} nextTitle={form.step === SOLUTION_STEPS.length - 1 ? t.common.seeResult : undefined}>
        {key === "objective" ? <Choice value={config.objective} onChange={(objective) => change(() => ({ objective }))} options={OBJECTIVES.map((v) => ({ value: v, title: x.objectives[v].title, text: x.objectives[v].text }))} error={need("objective")} testID="objective" /> : null}
        {key === "workflow" ? <Choice value={config.workflow} onChange={(workflow) => update((f) => ({ ...f, config: normaliseSolution(withWorkflow(f.config, workflow)) }))} options={SOLUTION_WORKFLOWS.map((v) => ({ value: v, title: workflowTitle(v), text: workflowText(texts(c), v).outcome }))} error={need("workflow")} testID="workflow" /> : null}
        {key === "capabilities" ? <Choice multi value={config.capabilities} onChange={(v) => change((f) => ({ capabilities: toggle(f.capabilities, v) }))} options={CAPABILITIES.map((v) => ({ value: v, ...x.capabilities[v] }))} error={need("capabilities")} testID="capability" /> : null}
        {key === "integrations" ? (
          <>
            <Notice>{x.integrationsNote}</Notice>
            <Choice multi value={config.integrations} onChange={(v) => change((f) => ({ integrations: toggle(f.integrations, v) }))} options={INTEGRATION_CATEGORIES.map((v) => ({ value: v, ...c.library.categories[v] }))} testID="integration" />
            {config.integrations.length === 0 ? <Txt tone="muted">{x.noIntegrations}</Txt> : null}
          </>
        ) : null}
        {key === "security" ? (
          <>
            <Choice legend={x.security.sensitivity.label} value={config.sensitivity} onChange={(sensitivity) => change(() => ({ sensitivity }))} options={SENSITIVITIES.map((v) => ({ value: v, ...x.security.sensitivity.options[v] }))} error={need("sensitivity")} testID="sensitivity" />
            <Choice legend={x.security.approval.label} hint={`${fill(x.approvalMinimum, { checkpoint: checkpoint(minimum.checkpoint) })} ${minimum.reasons.map((r) => x.security.approvalReasons[r]).join(" ")}`} value={config.approval} onChange={(approval) => change(() => ({ approval }))} options={allowedApprovals(config).map((v) => ({ value: v, ...c.team.checkpoints[v] }))} error={need("approval")} testID="approval" />
            <Choice legend={x.security.deployment.label} value={config.deployment} onChange={(deployment) => change(() => ({ deployment }))} options={DEPLOYMENTS.map((v) => ({ value: v, ...c.team.teamStep.deployment.options[v] }))} error={need("deployment")} testID="deployment" />
            <Choice
              multi
              legend={x.security.dataRules}
              value={[...(config.residency ? ["residency" as const] : []), ...(config.redaction ? ["redaction" as const] : [])]}
              onChange={(v) => change((f) => ({ [v]: !f[v] }))}
              options={[{ value: "residency" as const, title: x.security.residency.label, text: x.security.residency.hint }, { value: "redaction" as const, title: x.security.redaction.label, text: x.security.redaction.hint, disabled: redactionRequired(config) }]}
              testID="rule"
            />
          </>
        ) : null}
        {rules.length > 0 && (tried || key !== "security") && config.workflow ? (
          <Card>
            <Txt v="label">{x.compositionTitle}</Txt>
            {rules.map((rule) => <ErrorText key={rule}>{fill(x.composition[rule], { workflow: workflowTitle(config.workflow), capability: x.capabilities[WORKFLOW_CAPABILITY[config.workflow!]].title })}</ErrorText>)}
          </Card>
        ) : null}
      </Wizard>
    </>
  );
});
