import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { fill } from "@/core/content";
import {
  AGENTS, AGENT_KEYS, type AgentKey, type ArchitectureNode, CHALLENGES, COMPANY_SIZES, DEPARTMENTS, DEPLOYMENTS, INDUSTRIES, INTEGRATIONS, LANES, OPERATIONS, TEAM_MODEL_VERSION, type TeamConfig, VOLUMES,
  addAgent, addedAsDependency, agentConfigs, allowedCheckpoints, buildArchitecture, complexity, isComplete, minimumCheckpoint, normaliseAgentConfig, prerequisites, recommendAgents, relatedServices, removeAgent, requiredBy, risks, rolloutPlan, selectedAgents, selectionIssues, suggestedWorkflows, teamIntegrations, DATA_SOURCES,
} from "@/core/generated/ai-team";
import { appConfig } from "@/data/config";
import { AddToEnquiry } from "@/features/enquiry/AddToEnquiry";
import { TEAM_STEPS, type TeamForm, fetchTeamCosts, teamSummary, toTeamForm } from "@/features/team/model";
import { toRoiForm, withTeamCosts } from "@/features/roi/model";
import { formatEur } from "@/lib/format";
import { useApp } from "@/ui/app-context";
import { Bullets, Button, Card, Choice, Disclosure, ErrorText, KeyValue, Notice, Screen, Section, Txt } from "@/ui/kit";
import { ResultFooter } from "@/ui/ResultFooter";
import { ServiceLinks } from "@/ui/ServiceLinks";
import { useDraft } from "@/ui/use-draft";
import { useBack, Wizard } from "@/ui/Wizard";
import { withProject } from "@/ui/with-project";

type Draft = TeamForm & { step?: number };
const toDraft = (raw: unknown): Draft => ({ ...toTeamForm(raw), step: Math.min(Math.max(0, Number((raw as Draft | null)?.step) || 0), TEAM_STEPS.length - 1) });
/** What the result depends on: costs and the step do not change the plan. */
const configOf = ({ context, departments, chosen, agents, deployment, operations }: TeamForm): TeamConfig => ({ context, departments, chosen, agents, deployment, operations });

export default withProject(function Team({ project, records }) {
  const { store, t, c, say, locale } = useApp();
  const router = useRouter();
  const x = c.team;
  const { value: form, update, flush, settle } = useDraft(() => toDraft(records.team?.draft), (value) => store.saveDraft(project.id, "team", value));
  const config = configOf(form);
  const complete = isComplete(config);
  const [done, setDone] = useState(Boolean(records.team?.savedAt) && complete);
  const [tried, setTried] = useState(false);
  const [costState, setCostState] = useState<"idle" | "busy" | "offline" | "stale" | "error">("idle");
  useBack(done, () => setDone(false));
  const step = form.step ?? 0;
  const go = (next: number) => {
    setTried(false);
    update((f) => ({ ...f, step: next }));
  };
  /** Any change of the plan makes earlier costs wrong. */
  const change = (patch: (f: Draft) => Partial<Draft>) => update((f) => ({ ...f, ...patch(f), costs: undefined }));
  const context = (patch: Partial<TeamConfig["context"]>) => change((f) => ({ context: { ...f.context, ...patch } }));
  const name = (agent: AgentKey) => x.agents[agent].name;
  const names = (agents: AgentKey[]) => agents.map(name).join(", ");

  if (done && complete) {
    const r = x.result;
    const saved = Boolean(records.team?.savedAt && records.team.modelVersion === TEAM_MODEL_VERSION && JSON.stringify(configOf(toTeamForm(records.team.inputs))) === JSON.stringify(configOf(toTeamForm(config))));
    const agents = selectedAgents(config);
    const configs = agentConfigs(config);
    const level = complexity(config);
    const integrations = teamIntegrations(configs);
    const riskKeys = risks(config);
    const node = (n: ArchitectureNode): string => {
      if (n.kind === "agent") return name(n.agent);
      if (n.kind === "approval") return `${fill(x.architecture.nodes.approval, { agent: name(n.agent) })} (${x.checkpoints[n.checkpoint].title})`;
      return n.kind === "integration" ? x.integrations[n.integration] : x.architecture.nodes[n.kind];
    };
    const nodes = buildArchitecture(config).nodes;
    const factor = (f: (typeof level.factors)[number]): string => {
      const values = { count: "count" in f ? f.count : 0, volume: "volume" in f ? x.context.volume.options[f.volume] : "", deployment: "deployment" in f ? x.teamStep.deployment.options[f.deployment].title : "" };
      return `${fill(r.factors[f.kind], values)}: ${fill(r.pointsLabel, { points: f.points })}`;
    };
    const save = () => {
      settle();
      store.saveResult(project.id, "team", { draft: form, inputs: config, result: teamSummary(config), modelVersion: TEAM_MODEL_VERSION });
      say(t.common.saved);
    };
    const costs = async () => {
      setCostState("busy");
      const answer = await fetchTeamCosts({ baseUrl: appConfig.apiUrl, fetch }, config, locale);
      setCostState(answer.ok ? "idle" : answer.reason);
      if (answer.ok) update((f) => ({ ...f, costs: answer.costs }));
    };
    const toRoi = () => {
      flush();
      store.saveDraft(project.id, "roi", withTeamCosts(toRoiForm(records.roi?.draft), form.costs!));
      router.push(`/project/${project.id}/roi`);
    };
    return (
      <Screen testID="team-result" footer={<ResultFooter saved={saved} onSave={save} onEdit={() => { setDone(false); go(0); }} />}>
        <Stack.Screen options={{ title: t.tools.items.team.title }} />
        <Txt v="heading">{r.title}</Txt>
        <Card>
          <KeyValue label={r.complexityLabel} value={`${x.complexity[level.band]}, ${fill(r.pointsLabel, { points: level.points })}`} />
          <KeyValue label={x.summary.agents} value={String(agents.length)} />
          <KeyValue label={x.summary.integrations} value={String(integrations.length)} />
        </Card>
        <AddToEnquiry project={project} records={records} tool="team" draft={form} hint={t.enquiry.addTeam} />
        <Section title={r.rolesTitle}>
          {agents.map((agent) => (
            <Card key={agent}>
              <Txt v="label">{name(agent)}</Txt>
              <Txt tone="secondary">{x.agents[agent].short}</Txt>
              <Txt v="small" tone="muted">{`${r.checkpointLabel}: ${x.checkpoints[configs[agent].checkpoint].title}`}</Txt>
              <Txt v="small" tone="muted">{`${r.volumeLabel}: ${x.context.volume.options[configs[agent].volume]}`}</Txt>
            </Card>
          ))}
        </Section>
        <Section title={r.workflowsTitle}>
          {suggestedWorkflows(config).map((w) => (
            <Card key={w.key}>
              <Txt v="label">{r.workflows[w.key].title}</Txt>
              <Bullets items={w.steps.map((s) => (s.kind === "trigger" ? r.workflows[w.key].trigger : s.kind === "outcome" ? r.workflows[w.key].outcome : s.kind === "agent" ? name(s.agent) : fill(r.humanStep, { checkpoint: x.checkpoints[s.checkpoint].title })))} />
            </Card>
          ))}
        </Section>
        <Disclosure title={x.architecture.listTitle}>
          <Txt v="small" tone="muted">{x.architecture.notDeployed}</Txt>
          {LANES.filter((lane) => nodes.some((n) => n.lane === lane)).map((lane) => <View key={lane} style={{ gap: 4 }}><Txt v="label">{x.architecture.lanes[lane]}</Txt><Bullets items={nodes.filter((n) => n.lane === lane).map(node)} /></View>)}
        </Disclosure>
        <Section title={r.integrationsTitle}><Bullets items={integrations.map((i) => `${x.integrations[i]} (${DATA_SOURCES.has(i) ? r.dataSources : r.systems})`)} /></Section>
        {riskKeys.length > 0 ? <Section title={r.risksTitle}>{riskKeys.map((k) => <Card key={k}><Txt v="label">{r.risks[k].title}</Txt><Txt tone="secondary">{r.risks[k].text}</Txt></Card>)}</Section> : null}
        <Section title={r.prerequisitesTitle}>{prerequisites(config).map((k) => <Card key={k}><Txt v="label">{r.prerequisites[k].title}</Txt><Txt tone="secondary">{r.prerequisites[k].text}</Txt></Card>)}</Section>
        <Section title={r.rolloutTitle}>
          {rolloutPlan(config).map((p) => (
            <Card key={p.key}>
              <Txt v="label">{r.phases[p.key].title}</Txt>
              <Txt tone="secondary">{r.phases[p.key].goal}</Txt>
              {p.agents.length > 0 ? <Txt v="small">{names(p.agents)}</Txt> : null}
              <Txt v="small" tone="muted">{fill(r.weeks, { min: p.weeks[0], max: p.weeks[1] })}</Txt>
              <Txt v="small" tone="muted">{r.phases[p.key].exit}</Txt>
            </Card>
          ))}
          <Txt v="small" tone="muted">{r.effortNote}</Txt>
        </Section>

        <Section title={t.team.costs} text={appConfig.onlineCosts ? t.team.costsText : t.team.costOff} testID="team-costs">
          {form.costs ? (
            <Card>
              <KeyValue label={t.team.oneTime} value={formatEur(form.costs.implementationCost, locale)} />
              <KeyValue label={t.team.monthlyRun} value={formatEur(form.costs.runCost, locale)} />
              <KeyValue label={t.team.monthlyMaintenance} value={formatEur(form.costs.maintenanceCost, locale)} />
              {form.costs.monthlyTotal === undefined ? null : <KeyValue label={t.team.monthlyTotal} value={formatEur(form.costs.monthlyTotal, locale)} />}
              <Txt v="small" tone="muted">{`${t.team.expected} ${fill(x.costs.assumptionsVersion, { version: form.costs.version })}`}</Txt>
              <Txt v="small" tone="muted">{t.team.toRoiText}</Txt>
              <Button icon="chart" title={t.team.toRoi} onPress={toRoi} testID="team-to-roi" />
            </Card>
          ) : appConfig.onlineCosts ? <Button kind="secondary" title={costState === "busy" ? t.team.calculating : t.team.calculate} busy={costState === "busy"} onPress={costs} testID="team-costs-load" /> : null}
          {costState === "offline" ? <Notice tone="warning">{t.team.costOffline}</Notice> : costState === "stale" ? <Notice tone="warning">{t.team.costStale}</Notice> : costState === "error" ? <Notice tone="warning">{t.team.costError}</Notice> : null}
        </Section>
        <ServiceLinks title={r.servicesTitle} keys={relatedServices(config)} />
        <Disclosure title={r.complexityTitle}><Bullets items={level.factors.map(factor)} /><Txt v="small" tone="muted">{r.bandsNote}</Txt></Disclosure>
        <Disclosure title={r.methodologyTitle}><Bullets items={r.methodology} /></Disclosure>
        <Txt v="small" tone="muted">{r.disclaimer}</Txt>
      </Screen>
    );
  }

  const key = TEAM_STEPS[step];
  const selected = selectedAgents(config);
  const issues = selectionIssues(selected);
  const missing = {
    context: !form.context.industry || !form.context.size || !form.context.leadDepartment || !form.context.challenge || !form.context.volume,
    departments: form.departments.length === 0,
    agents: issues.length > 0,
    data: !form.deployment || !form.operations,
    approval: false,
  };
  const next = () => {
    setTried(true);
    if (missing[key]) return say(t.common.missing);
    if (step < TEAM_STEPS.length - 1) return go(step + 1);
    const first = TEAM_STEPS.findIndex((s) => missing[s]);
    if (first >= 0) return go(first);
    setDone(true);
  };
  const need = (bad: boolean) => (tried && bad ? t.common.missing : undefined);

  const agentCard = (agent: AgentKey, reason?: string) => {
    const on = selected.includes(agent);
    const by = requiredBy(selected, agent);
    const text = x.agents[agent];
    return (
      <Card key={agent}>
        <Txt v="label">{text.name}</Txt>
        <Txt tone="secondary">{text.short}</Txt>
        {reason ? <Txt v="small" tone="brand">{reason}</Txt> : null}
        {on && addedAsDependency(selected, form.chosen).includes(agent) ? <Txt v="small" tone="muted">{fill(x.agentsStep.addedFor, { agents: names(by) })}</Txt> : null}
        {on && by.length > 0 ? <Txt v="small" tone="muted">{fill(x.agentsStep.requiredBy, { agents: names(by) })}</Txt> : (
          <Button kind={on ? "secondary" : "primary"} icon={on ? "check" : "plus"} title={on ? `${x.agentsStep.inTeam}. ${x.agentsStep.remove}` : x.agentsStep.add} onPress={() => change((f) => ({ chosen: on ? removeAgent(f.chosen, agent) : addAgent(f.chosen, agent) }))} testID={`agent-${agent}`} />
        )}
      </Card>
    );
  };
  const recommended = recommendAgents(form.context, form.departments);
  const reasonText = (r: (typeof recommended)[number]) => {
    const [first] = r.reasons;
    if (!first) return undefined;
    return fill(x.agentsStep.reasons[first.kind], { challenge: "challenge" in first ? x.context.challenge.options[first.challenge] : "", department: "department" in first ? x.departments.options[first.department].title : "" });
  };
  const rest = AGENT_KEYS.filter((a) => !recommended.some((r) => r.agent === a));
  const configs = agentConfigs(config);

  return (
    <>
      <Stack.Screen options={{ title: t.tools.items.team.title }} />
      <Wizard testID="team" step={step} total={TEAM_STEPS.length} title={x.steps[key].title} text={x.steps[key].description} onBack={step > 0 ? () => go(step - 1) : undefined} onNext={next} nextTitle={step === TEAM_STEPS.length - 1 ? t.team.seeResult : undefined}>
        {key === "context" ? (
          <>
            <Choice legend={x.context.challenge.label} value={form.context.challenge} onChange={(challenge) => context({ challenge })} options={CHALLENGES.map((v) => ({ value: v, title: x.context.challenge.options[v] }))} error={need(!form.context.challenge)} testID="challenge" />
            <Choice legend={x.context.leadDepartment.label} value={form.context.leadDepartment} onChange={(leadDepartment) => change((f) => ({ context: { ...f.context, leadDepartment }, departments: f.departments.includes(leadDepartment) ? f.departments : DEPARTMENTS.filter((d) => d === leadDepartment || f.departments.includes(d)) }))} options={DEPARTMENTS.filter((d) => d !== "custom").map((v) => ({ value: v, title: x.departments.options[v].title }))} error={need(!form.context.leadDepartment)} testID="lead" />
            <Choice legend={x.context.volume.label} hint={x.context.volume.hint} value={form.context.volume} onChange={(volume) => context({ volume })} options={VOLUMES.map((v) => ({ value: v, title: x.context.volume.options[v] }))} error={need(!form.context.volume)} testID="volume" />
            <Choice legend={x.context.industry.label} value={form.context.industry} onChange={(industry) => context({ industry })} options={INDUSTRIES.map((v) => ({ value: v, title: x.context.industry.options[v] }))} error={need(!form.context.industry)} testID="industry" />
            <Choice legend={x.context.size.label} value={form.context.size} onChange={(size) => context({ size })} options={COMPANY_SIZES.map((v) => ({ value: v, title: x.context.size.options[v] }))} error={need(!form.context.size)} testID="size" />
          </>
        ) : null}
        {key === "departments" ? (
          <Choice multi hint={x.departments.hint} value={form.departments} onChange={(d) => change((f) => ({ departments: d === f.context.leadDepartment ? f.departments : DEPARTMENTS.filter((v) => (v === d ? !f.departments.includes(d) : f.departments.includes(v))) }))} options={DEPARTMENTS.map((v) => ({ value: v, title: x.departments.options[v].title, text: v === form.context.leadDepartment ? x.departments.lead : x.departments.options[v].text }))} error={need(form.departments.length === 0)} testID="department" />
        ) : null}
        {key === "agents" ? (
          <>
            <Txt v="label">{fill(x.agentsStep.selectedCount, { n: selected.length })}</Txt>
            {tried ? issues.map((i) => <ErrorText key={i.kind}>{fill(x.agentsStep.issues[i.kind], "need" in i ? { need: i.need, have: i.have } : {})}</ErrorText>) : null}
            {recommended.length > 0 ? <Section title={x.agentsStep.recommendedTitle}>{recommended.map((r) => agentCard(r.agent, reasonText(r)))}</Section> : null}
            <Section title={x.agentsStep.otherTitle}>{rest.filter((a) => AGENTS[a].role === "task").map((a) => agentCard(a))}</Section>
            <Section title={x.agentsStep.teamTitle}>{rest.filter((a) => AGENTS[a].role !== "task").map((a) => agentCard(a))}</Section>
          </>
        ) : null}
        {key === "data" ? (
          <>
            {selected.map((agent) => {
              const def = AGENTS[agent];
              const options = INTEGRATIONS.filter((i) => def.integrations.includes(i) || def.optionalIntegrations.includes(i));
              const current = configs[agent];
              return options.length === 0 ? null : (
                <Card key={agent}>
                  <Txt v="label">{name(agent)}</Txt>
                  <Choice multi legend={x.teamStep.integrations} value={current.integrations} onChange={(i) => change((f) => ({ agents: { ...f.agents, [agent]: normaliseAgentConfig(agent, { ...current, integrations: current.integrations.includes(i) ? current.integrations.filter((v) => v !== i) : [...current.integrations, i] }) } }))} options={options.map((i) => ({ value: i, title: x.integrations[i], text: def.integrations.includes(i) ? x.teamStep.required : undefined, disabled: def.integrations.includes(i) }))} />
                </Card>
              );
            })}
            <Choice legend={x.teamStep.deployment.label} value={form.deployment} onChange={(deployment) => change(() => ({ deployment }))} options={DEPLOYMENTS.map((v) => ({ value: v, ...x.teamStep.deployment.options[v] }))} error={need(!form.deployment)} testID="deployment" />
            <Choice legend={x.teamStep.operations.label} value={form.operations} onChange={(operations) => change(() => ({ operations }))} options={OPERATIONS.map((v) => ({ value: v, ...x.teamStep.operations.options[v] }))} error={need(!form.operations)} testID="operations" />
          </>
        ) : null}
        {key === "approval" ? (
          <>
            <Notice>{x.approvalStep.note}</Notice>
            {selected.map((agent) => (
              <Card key={agent}>
                <Txt v="label">{name(agent)}</Txt>
                <Choice legend={x.teamStep.checkpoint} hint={x.checkpointReasons[minimumCheckpoint(agent).reason]} value={configs[agent].checkpoint} onChange={(checkpoint) => change((f) => ({ agents: { ...f.agents, [agent]: normaliseAgentConfig(agent, { ...configs[agent], checkpoint }) } }))} options={allowedCheckpoints(agent).map((v) => ({ value: v, ...x.checkpoints[v] }))} />
              </Card>
            ))}
          </>
        ) : null}
      </Wizard>
    </>
  );
});
