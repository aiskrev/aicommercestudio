import { type Locale, fill, service, siteContent } from "@/core/content";
import { type LibraryKey, agentText, workflowText } from "@/core/generated/agent-library";
import type { TeamConfig } from "@/core/generated/ai-team";
import { type ProcessInput, rankOpportunities } from "@/core/generated/finder";
import { type ReadinessAnswers, scoreReadiness } from "@/core/generated/readiness";
import { ROI_FIELDS, SCENARIO_KEYS } from "@/core/generated/roi";
import { type SolutionConfig, proposedAgents } from "@/core/generated/solution";
import type { Project, ToolKey, ToolRecord } from "@/data/projects";
import { appConfig } from "@/data/config";
import { SUMMARY_KEYS, hasBriefContent, summarise, toBrief } from "@/features/brief/model";
import { briefGroups, lineText, toEnquiryBrief } from "@/features/enquiry/brief";
import { metricRows, savedRoi, toRoiForm } from "@/features/roi/model";
import { teamSummary, toTeamForm } from "@/features/team/model";
import { uiText } from "@/i18n";
import { formatDate, formatNumber } from "@/lib/format";

export const SECTION_KEYS = ["brief", "roi", "assumptions", "finder", "team", "readiness", "solution", "services", "enquiry", "notes"] as const;
/** Listed so the user can add them, but only on their own choice. */
const OPTIONAL: readonly SectionKey[] = ["enquiry", "notes"];
export type SectionKey = (typeof SECTION_KEYS)[number];

export type Block = { type: "heading"; text: string } | { type: "paragraph"; text: string } | { type: "list"; items: string[] } | { type: "table"; head: string[]; rows: string[][] };
export interface Section { key: SectionKey; title: string; blocks: Block[] }
type Records = Partial<Record<ToolKey, ToolRecord>>;

/**
 * Every section that has saved content. Contacts are never here: they are not stored. Notes are listed
 * so the user can add them, and are off by default (defaultSelection).
 */
export function buildSections(project: Project, records: Records, locale: Locale): Section[] {
  const t = uiText(locale);
  const c = siteContent(locale);
  const out: Section[] = [];
  const add = (key: SectionKey, blocks: Block[]) => blocks.length > 0 && out.push({ key, title: t.export.s[key], blocks });
  const model = (record: ToolRecord): Block => ({ type: "paragraph", text: fill(t.export.model, { version: record.modelVersion ?? "", date: formatDate(record.savedAt ?? 0, locale) }) });

  const brief = toBrief(project.brief);
  if (hasBriefContent(brief)) {
    const summary = summarise(project.kind, brief, locale, { unanswered: (q) => fill(t.brief.unanswered, { q }) });
    add("brief", SUMMARY_KEYS.filter((k) => summary[k].length > 0).flatMap((k): Block[] => [{ type: "heading", text: t.brief[k] }, { type: "list", items: summary[k] }]));
  }

  const roi = savedRoi(records.roi);
  if (roi && records.roi) {
    const columns = SCENARIO_KEYS.map((key) => metricRows(c.roi, roi.result[key], locale));
    const description = toRoiForm(records.roi.draft).description;
    add("roi", [
      ...(description ? [{ type: "paragraph" as const, text: `${c.roi.description.label}: ${description}` }] : []),
      {
        type: "table",
        head: [t.compare.metric, ...SCENARIO_KEYS.map((key) => c.roi.scenarios[key].title)],
        rows: columns[1].map((row) => [row.label, ...columns.map((rows) => rows.find((r) => r.key === row.key)?.value ?? "–")]),
      },
      model(records.roi),
      { type: "paragraph", text: c.roi.disclaimer },
    ]);
    add("assumptions", [
      { type: "table", head: [t.compare.metric, t.roi.original], rows: ROI_FIELDS.map((f) => [c.roi.fields[f].label, `${formatNumber(roi.inputs[f], locale, 2)} ${c.roi.fields[f].unit}`]) },
      { type: "list", items: SCENARIO_KEYS.map((key) => `${c.roi.scenarios[key].title}: ${c.roi.scenarios[key].text}`) },
    ]);
  }

  const finder = records.finder;
  if (finder?.savedAt) {
    const f = c.finder;
    const ranked = rankOpportunities((finder.inputs as { processes: ProcessInput[] }).processes);
    add("finder", [
      ...ranked.flatMap((p): Block[] => [
        { type: "heading", text: `${p.rank}. ${p.name}` },
        {
          type: "list",
          items: [
            `${f.result.suitability}: ${p.suitability} ${f.result.outOf}`,
            `${f.categories[p.category].title}. ${f.categories[p.category].text}`,
            `${f.result.patternLabel}: ${f.patterns[p.pattern].title}`,
            `${f.result.riskLabel}: ${f.result.risks[p.risk]}${p.approvalRequired ? `. ${f.result.approvalMandatory}` : ""}`,
            ...p.blockers.map((b) => `${f.result.blockersLabel}: ${f.blockers[b]}`),
            ...p.nextSteps.map((s) => f.nextSteps[s]),
          ],
        },
      ]),
      model(finder),
      { type: "paragraph", text: f.disclaimer },
    ]);
  }

  const team = records.team;
  if (team?.savedAt) {
    const config = toTeamForm(team.inputs) as TeamConfig;
    const s = teamSummary(config);
    const r = c.team.result;
    add("team", [
      { type: "heading", text: r.rolesTitle },
      { type: "list", items: s.selected.map((a) => `${c.team.agents[a].name}. ${c.team.checkpoints[s.configs[a].checkpoint].title}`) },
      { type: "heading", text: r.complexityTitle },
      { type: "paragraph", text: `${c.team.complexity[s.complexity.band]} (${fill(r.pointsLabel, { points: s.complexity.points })})` },
      ...(s.risks.length > 0 ? [{ type: "heading" as const, text: r.risksTitle }, { type: "list" as const, items: s.risks.map((k) => `${r.risks[k].title}: ${r.risks[k].text}`) }] : []),
      { type: "heading", text: r.rolloutTitle },
      { type: "list", items: s.rollout.map((p) => `${r.phases[p.key].title}: ${p.agents.map((a) => c.team.agents[a].name).join(", ")}. ${fill(r.weeks, { min: p.weeks[0], max: p.weeks[1] })}`) },
      model(team),
      { type: "paragraph", text: r.disclaimer },
    ]);
  }

  const readiness = records.readiness;
  if (readiness?.savedAt) {
    const result = scoreReadiness(readiness.inputs as ReadinessAnswers);
    if (result.complete) {
      const r = c.readiness.result;
      add("readiness", [
        { type: "paragraph", text: `${r.overallLabel}: ${result.overall} ${r.outOf}. ${r.bands[result.band].title}. ${r.bands[result.band].description}` },
        { type: "list", items: result.dimensions.map((d) => `${c.readiness.steps[d.dimension].title}: ${d.score}`) },
        ...(result.blockers.length > 0 ? [{ type: "heading" as const, text: r.blockersTitle }, { type: "list" as const, items: result.blockers.map((b) => `${r.blockers[b].title}: ${r.blockers[b].text}`) }] : []),
        { type: "heading", text: r.actionsTitle },
        { type: "list", items: result.actions.map((a) => `${r.actions[a].title}: ${r.actions[a].text}`) },
        model(readiness),
      ]);
    }
  }

  const solution = records.solution;
  if (solution?.savedAt) {
    const config = solution.inputs as SolutionConfig;
    const content = { teamTool: c.team, agentLibrary: c.library };
    add("solution", [
      {
        type: "list",
        items: [
          config.objective ? `${c.solution.steps.objective.title}: ${c.solution.objectives[config.objective].title}` : "",
          config.workflow ? `${c.solution.steps.workflow.title}: ${workflowText(content, config.workflow).title}` : "",
          `${c.solution.steps.capabilities.title}: ${config.capabilities.map((k) => c.solution.capabilities[k].title).join(", ")}`,
          config.approval ? `${c.team.result.checkpointLabel}: ${c.team.checkpoints[config.approval].title}` : "",
        ].filter(Boolean),
      },
      { type: "heading", text: c.team.result.rolesTitle },
      { type: "list", items: proposedAgents(config).map(({ agent }) => agentText(content, agent as LibraryKey).name) },
      model(solution),
      { type: "paragraph", text: c.solution.designNotice },
    ]);
  }

  add("services", project.services.length > 0 ? [{ type: "list", items: project.services.map((key) => `${service(locale, key).shortTitle}. ${service(locale, key).summary}`) }] : []);
  if (appConfig.projectBrief) {
    add("enquiry", briefGroups(toEnquiryBrief(records.enquiry), locale).flatMap((group): Block[] => [{ type: "heading", text: group.title }, { type: "list", items: group.lines.map((line) => `${line.label}: ${lineText(line, locale)}`) }]));
  }
  add("notes", project.notes.trim() ? [{ type: "paragraph", text: project.notes.trim() }] : []);
  return out;
}

export const defaultSelection = (sections: Section[]): SectionKey[] => sections.map((s) => s.key).filter((k) => !OPTIONAL.includes(k));

export const escapeHtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export interface DocumentMeta { project: Project; locale: Locale; appVersion: string; now: number }

const kindLine = ({ project, locale }: DocumentMeta) => uiText(locale).kinds[project.kind].title;

export function toText(sections: Section[], meta: DocumentMeta): string {
  const t = uiText(meta.locale).export;
  const lines = [meta.project.name, kindLine(meta), ""];
  for (const section of sections) {
    lines.push(section.title.toLocaleUpperCase(), "");
    for (const block of section.blocks) {
      if (block.type === "heading") lines.push(block.text);
      else if (block.type === "paragraph") lines.push(block.text, "");
      else if (block.type === "list") lines.push(...block.items.map((item) => `- ${item}`), "");
      else lines.push(...block.rows.map((row) => `- ${row[0]}: ${row.length === 2 ? row[1] : row.slice(1).map((cell, i) => `${block.head[i + 1]} ${cell}`).join("; ")}`), "");
    }
  }
  lines.push(fill(t.generated, { date: formatDate(meta.now, meta.locale), version: meta.appVersion }), t.disclaimer);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const blockHtml = (block: Block): string => {
  if (block.type === "heading") return `<h3>${escapeHtml(block.text)}</h3>`;
  if (block.type === "paragraph") return block.text.split(/\n+/).map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  if (block.type === "list") return `<ul>${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
  const cells = (row: string[], tag: "td" | "th") => row.map((cell) => `<${tag}>${escapeHtml(cell)}</${tag}>`).join("");
  return `<table><thead><tr>${cells(block.head, "th")}</tr></thead><tbody>${block.rows.map((row) => `<tr>${cells(row, "td")}</tr>`).join("")}</tbody></table>`;
};

/** Self-contained: no script, image, font or network request. The CSP backs up the escaping. */
export function toHtml(sections: Section[], meta: DocumentMeta): string {
  const t = uiText(meta.locale).export;
  return `<!DOCTYPE html><html lang="${meta.locale}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(meta.project.name)}</title><style>
@page { size: A4; margin: 18mm 16mm; }
* { box-sizing: border-box; }
/* Not the iPhone system font: its Bulgarian letter forms cannot be copied or searched in a PDF. */
body { font-family: Roboto, "Noto Sans", Arial, sans-serif; font-size: 11pt; line-height: 1.45; color: #0e1012; margin: 0; overflow-wrap: anywhere; }
header { border-bottom: 2pt solid #1d4ed8; padding-bottom: 8pt; margin-bottom: 14pt; }
header small { color: #1d4ed8; font-weight: 600; }
h1 { font-size: 20pt; line-height: 1.2; margin: 4pt 0; }
h2 { font-size: 14pt; margin: 18pt 0 6pt; break-after: avoid; }
h3 { font-size: 11pt; margin: 10pt 0 3pt; break-after: avoid; }
p { margin: 0 0 6pt; } ul { margin: 0 0 6pt; padding-left: 16pt; } li { margin-bottom: 2pt; break-inside: avoid; }
table { width: 100%; border-collapse: collapse; margin: 6pt 0; font-size: 9.5pt; table-layout: fixed; }
thead { display: table-header-group; } tr { break-inside: avoid; }
th, td { border: 0.5pt solid #a3abb5; padding: 4pt 5pt; text-align: left; vertical-align: top; } th { background: #eef2f8; }
footer { margin-top: 18pt; padding-top: 6pt; border-top: 0.5pt solid #a3abb5; font-size: 9pt; color: #4b5563; }
</style></head><body><header><small>A.I. Commerce Studio</small><h1>${escapeHtml(meta.project.name)}</h1><div>${escapeHtml(kindLine(meta))}</div></header>
${sections.map((s) => `<section><h2>${escapeHtml(s.title)}</h2>${s.blocks.map(blockHtml).join("")}</section>`).join("\n")}
<footer><p>${escapeHtml(fill(t.generated, { date: formatDate(meta.now, meta.locale), version: meta.appVersion }))}</p><p>${escapeHtml(t.disclaimer)}</p></footer></body></html>`;
}

/** Safe file name in any alphabet. */
export const fileName = (name: string) => `${name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "project"}.pdf`;

