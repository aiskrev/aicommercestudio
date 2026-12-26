import * as Clipboard from "expo-clipboard";
import * as Crypto from "expo-crypto";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";

import { fill, publicData, service, serviceKeys } from "@/core/content";
import { AI_MANAGED_SERVICE, type ContactErrors, type ContactField, type ContactValues, LIMITS, QUOTE_OPTIONS, emptyContactValues, toPayload, validateContact } from "@/core/generated/contact-validation";
import { isEmptyBrief, toBriefPayload } from "@/core/generated/project-brief";
import type { ServiceKey } from "@/core/generated/types";
import { appConfig } from "@/data/config";
import { BriefLines } from "@/features/enquiry/BriefLines";
import { briefSpec, toEnquiryBrief } from "@/features/enquiry/brief";
import { type SectionKey, buildSections, defaultSelection, toText } from "@/features/export/document";
import { HumanContact } from "@/features/quote/HumanContact";
import { type Operation, type QuoteDraft, toQuoteDraft, toSent } from "@/features/quote/record";
import { type FormToken, type SubmitResult, fetchFormToken, messageIssue, messageLength, sendOnce } from "@/features/quote/submit";
import { useApp } from "@/ui/app-context";
import { confirm } from "@/ui/dialogs";
import { Button, Card, Choice, Disclosure, Field, KeyValue, LinkRow, Notice, Screen, Txt } from "@/ui/kit";
import { openExternal, siteUrl, useExternal } from "@/ui/links";
import { useDraft } from "@/ui/use-draft";
import { Wizard } from "@/ui/Wizard";
import { withProject } from "@/ui/with-project";

const OTHER = "other";
/** AI Managed Services has its own long questionnaire on the website; here the request goes out as "other" and the text names it. */
const SERVICES = [...serviceKeys.filter((key) => key !== AI_MANAGED_SERVICE), OTHER];
/** Short enough for the 5000 characters of the form in the usual case; the user can add the rest. */
const DEFAULT_SECTIONS: SectionKey[] = ["brief", "roi", "services"];
const STEPS = ["review", "choose", "contact", "send"] as const;
const SEND_STEP = STEPS.indexOf("send");
const CONTACT_STEP = STEPS.indexOf("contact");
const takesBrief = (token: FormToken) => (token.accepts ?? []).includes("project_brief");
const FIELD_STEP: Partial<Record<ContactField, number>> = { message: 0, service: 1, platform: 1, budget_range: 1, timeline: 1, website_url: 1, name: 2, company: 2, email: 2, phone: 2, privacy_acknowledged: 2 };

export default withProject(function Quote({ project, records }) {
  const { store, t, c, locale, say } = useApp();
  const external = useExternal();
  const router = useRouter();
  const params = useLocalSearchParams<{ brief?: string }>();
  const q = t.quote;
  const native = appConfig.nativeRequests;
  const steps = native ? STEPS : STEPS.slice(0, 1);
  const sections = useMemo(() => buildSections(project, records, locale), [project, records, locale]);
  const sent = toSent(records.quote);
  const earlier = sent?.state === "unknown" ? sent.operation : undefined;
  const [composedAt, setComposedAt] = useState(() => earlier?.composedAt ?? Date.now());
  const compose = (keys: string[]) => toText(sections.filter((s) => keys.includes(s.key)), { project, locale, appVersion: appConfig.version, now: composedAt });

  const usual = defaultSelection(sections).filter((k) => DEFAULT_SECTIONS.includes(k));
  const { value: draft, update, flush } = useDraft<QuoteDraft>(
    () => {
      const stored = toQuoteDraft(records.quote?.draft);
      if (params.brief !== "1" || earlier) return stored;
      // The website's form takes only text, so there the summary becomes a part of it.
      return native ? { ...stored, attach: true } : stored.edited ? stored : { ...stored, sections: [...new Set([...(stored.sections ?? usual), "enquiry"])] };
    },
    (value) => store.saveDraft(project.id, "quote", value),
  );
  const chosen = (draft.sections as SectionKey[] | undefined) ?? usual;
  // Until the user edits the text it always follows the project.
  const message = draft.edited && draft.message !== undefined ? draft.message : compose(chosen);
  const issue = messageIssue(message);

  const brief = toEnquiryBrief(records.enquiry);
  const offerBrief = native && appConfig.projectBrief && !isEmptyBrief(brief);
  const attached = offerBrief && Boolean(draft.attach);
  const attachment = attached ? toBriefPayload(brief, briefSpec, locale) : null;
  const suggested = attached ? briefSpec.tools[brief.items[0]?.tool]?.service : undefined;

  // Contacts live only in this screen: they are never written to the database.
  const [contact, setContact] = useState({ name: "", company: "", email: "", phone: "", privacy: false });
  const [step, setStep] = useState(0);
  const [tried, setTried] = useState(false);
  const [server, setServer] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<{ text: string; contact?: boolean } | null>(null);
  /** The server does not take the summary: known from its token, or from its refusal. */
  const [briefRefused, setBriefRefused] = useState(false);
  /** Sending the same request again; the project still says that its state is unknown. */
  const [repeating, setRepeating] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const token = useRef<FormToken | null>(null);
  const http = useMemo(() => ({ baseUrl: appConfig.apiUrl, fetch }), []);

  const values: ContactValues = {
    ...emptyContactValues(draft.service ?? project.services.find((s) => s !== AI_MANAGED_SERVICE) ?? (suggested && SERVICES.includes(suggested) ? suggested : ""), "quote"),
    message, name: contact.name, company: contact.company, email: contact.email, phone: contact.phone, privacy_acknowledged: contact.privacy,
    platform: draft.platform ?? "", budget_range: draft.budget ?? "", timeline: draft.timeline ?? "", website_url: draft.website ?? "", marketing_consent: false,
  };
  const errors: ContactErrors = validateContact(values, c.validation, SERVICES);
  const error = (field: ContactField) => server[field] ?? (tried ? errors[field] : undefined);
  const badStep = (index: number) => (Object.keys(errors) as ContactField[]).some((f) => FIELD_STEP[f] === index) || (index === 0 && issue !== null);
  const set = (patch: Partial<QuoteDraft>) => update((d) => ({ ...d, ...patch }));
  const type = (patch: Partial<typeof contact>) => {
    setServer({});
    setContact((x) => ({ ...x, ...patch }));
  };

  // A token has to be a few seconds old when it is used, so it is fetched while the user fills in the form.
  useEffect(() => {
    if (!native || step < 2 || token.current) return;
    let live = true;
    void fetchFormToken(http, locale).then((result) => {
      if (!live || "kind" in result) return;
      token.current = result;
      setBriefRefused(!takesBrief(result));
    });
    return () => {
      live = false;
    };
  }, [native, step, http, locale]);

  const toggle = (key: SectionKey) => {
    const next = chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key];
    const apply = () => set({ sections: next, message: undefined, edited: false });
    if (draft.edited) confirm({ title: q.rebuild, text: q.rebuildConfirm, ok: q.rebuild, cancel: t.common.cancel, onOk: apply });
    else apply();
  };
  /** For a server that takes only text: the chosen lines become a part of the message, which stays visible. */
  const asText = () => {
    const apply = () => set({ attach: false, sections: [...new Set([...chosen, "enquiry" as const])], message: undefined, edited: false });
    if (draft.edited) confirm({ title: q.rebuild, text: q.rebuildConfirm, ok: q.rebuild, cancel: t.common.cancel, onOk: apply });
    else apply();
  };
  const issueText = () => {
    if (!issue) return undefined;
    if (issue.kind === "short") return fill(q.tooShort, { n: issue.min });
    if (issue.kind === "long") return fill(q.tooLong, { n: issue.over });
    return issue.kind === "links" ? q.links : t.common.secret;
  };

  type Refusal = Exclude<SubmitResult, { kind: "accepted" | "unknown" | "received" | "no_brief" | "no_repeat" }>;
  const explain = (result: Refusal): { text: string; contact?: boolean } => {
    // Only this attempt is known to have failed: the first one may still be with the studio.
    if (earlier) return { text: result.kind === "invalid" ? q.repeatInvalid : q.repeatFailed, contact: true };
    if (result.kind === "rate") return { text: fill(q.rate, { n: Math.max(1, Math.ceil((result.retryAfter ?? 600) / 60)) }), contact: true };
    return { text: { offline: q.offline, token: q.token, spam: q.spam, rejected: q.rejected, invalid: q.invalid }[result.kind], contact: result.kind === "offline" || result.kind === "rejected" };
  };
  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    setServer({});
    const operation: Operation = earlier ?? { key: Crypto.randomUUID(), composedAt };
    let recognised = false;
    const result = await sendOnce({
      http,
      locale,
      token: token.current,
      onToken: (value) => {
        token.current = value;
        setBriefRefused(!takesBrief(value));
      },
      check: (accepts) => {
        if (attachment && !accepts.includes("project_brief")) return { kind: "no_brief" };
        return earlier && !accepts.includes("submission_key") ? { kind: "no_repeat" } : null;
      },
      payload: (formToken) => ({ ...toPayload(values, formToken, locale), ...(attachment ? { project_brief: attachment } : {}), ...(recognised ? { submission_key: operation.key } : {}) }),
      // Written before the request leaves: closing the app now must not look like "not sent".
      onPosting: (accepts) => {
        recognised = accepts.includes("submission_key");
        set({ sent: { state: "sending", at: Date.now(), ...(recognised ? { operation } : {}) } });
        flush();
      },
    });
    if (result.kind !== "no_brief") token.current = null;
    if (result.kind === "accepted" || result.kind === "received") {
      set({ sent: result.kind === "accepted" ? { state: "sent", reference: result.reference, at: Date.now() } : { state: "received", at: Date.now() } });
      setContact({ name: "", company: "", email: "", phone: "", privacy: false });
      setRepeating(false);
    } else if (result.kind === "unknown" || result.kind === "no_repeat") {
      set({ sent: { state: "unknown", at: Date.now(), ...(recognised ? { operation } : {}) } });
      setRepeating(false);
    } else if (result.kind === "no_brief") {
      setStep(SEND_STEP);
    } else {
      set({ sent: earlier ? { state: "unknown", at: Date.now(), operation: earlier } : undefined });
      const refusal = result.kind === "invalid" ? result.fields.project_brief : undefined;
      setProblem(refusal ? { text: refusal } : explain(result));
      if (refusal) setBriefRefused(true);
      if (result.kind === "invalid") {
        setServer(result.fields);
        const first = Object.keys(result.fields).map((f) => FIELD_STEP[f as ContactField]).find((s) => s !== undefined);
        if (first !== undefined) setStep(first);
      }
    }
    flush();
    sending.current = false;
    setBusy(false);
  };

  if (sent && !busy && !repeating) {
    const again = () => {
      set({ sent: undefined });
      flush();
      setComposedAt(Date.now());
      setStep(0);
    };
    /** The contacts are not kept, so after a restart they have to be typed again. */
    const repeat = () => {
      setProblem(null);
      setTried(false);
      setRepeating(true);
      if (!issue && Object.keys(errors).length === 0) void send();
      else setStep(CONTACT_STEP);
    };
    return (
      <Screen testID="quote-status">
        <Stack.Screen options={{ title: q.title }} />
        {sent.state === "sent" ? (
          <>
            <Notice tone="success" title={q.ok}>{q.okText}</Notice>
            <Card><Txt v="small" tone="muted">{q.reference}</Txt><Txt v="number" selectable testID="quote-reference">{sent.reference}</Txt></Card>
            <Button kind="secondary" title={q.newRequest} onPress={() => confirm({ title: q.newRequest, text: fill(q.alreadySent, { ref: sent.reference }), ok: q.newRequest, cancel: t.common.cancel, onOk: again })} />
          </>
        ) : sent.state === "received" ? (
          <>
            <Notice tone="success" title={q.received}>{q.receivedText}</Notice>
            <HumanContact />
            <Button kind="secondary" title={q.newRequest} onPress={() => confirm({ title: q.newRequest, text: q.receivedNew, ok: q.newRequest, cancel: t.common.cancel, onOk: again })} testID="quote-new" />
          </>
        ) : sent.operation ? (
          <>
            <Notice tone="warning" title={q.unknown}>{q.unknownSafe}</Notice>
            <Button title={q.repeat} onPress={repeat} testID="quote-repeat" />
            <HumanContact />
          </>
        ) : (
          <>
            <Notice tone="warning" title={q.unknown}>{q.unknownText}</Notice>
            <HumanContact />
            <Button kind="secondary" title={q.sendAgain} onPress={() => confirm({ title: q.sendAgain, text: q.sendAgainText, ok: q.sendAgain, cancel: t.common.cancel, onOk: again })} testID="quote-again" />
          </>
        )}
      </Screen>
    );
  }

  const openForm = async () => {
    await Clipboard.setStringAsync(message);
    if (!(await openExternal(siteUrl("contact", locale)))) say(t.export.copied);
  };
  const next = () => {
    setTried(true);
    if (badStep(step)) return say(c.form.errorSummary);
    if (!native) return void openForm();
    if (step < steps.length - 1) {
      setTried(false);
      return setStep(step + 1);
    }
    const first = [0, 1, 2].find(badStep);
    if (first !== undefined) return setStep(first);
    void send();
  };
  const key = steps[step];
  const nextTitle = !native ? q.copyAndOpen : key === "send" ? (busy ? q.sending : q.send) : undefined;
  const serviceName = (value: string) => (value === OTHER ? c.form.serviceOther : value ? service(locale, value as ServiceKey).shortTitle : "–");

  return (
    <>
      <Stack.Screen options={{ title: q.title }} />
      <Wizard testID="quote" step={step} total={steps.length} title={q.steps[key]} onBack={step > 0 && !busy ? () => setStep(step - 1) : undefined} onNext={next} nextTitle={nextTitle}>
        {repeating ? <Notice>{q.repeatNote}</Notice> : null}
        {problem ? <Notice tone="danger">{problem.text}</Notice> : null}
        {problem?.contact ? <HumanContact message={message} /> : null}
        {key === "review" ? (
          <>
            {native ? null : <Notice title={q.browserTitle}>{q.browserText}</Notice>}
            <Card><KeyValue label={q.recipient} value={publicData.company.legalName} /><KeyValue label={q.purpose} value={q.purposeText} /></Card>
            {sections.length > 0 ? <Choice multi legend={t.export.sections} hint={q.chooseText} value={chosen} onChange={toggle} options={sections.map((s) => ({ value: s.key, title: s.title }))} testID="quote-section" /> : null}
            <Field label={q.message} hint={`${q.messageHint} ${fill(q.counter, { n: messageLength(message), max: LIMITS.message.max })}`} multiline value={message} onChangeText={(text) => set({ message: text, edited: true })} error={issue && (tried || issue.kind !== "short") ? issueText() : undefined} testID="quote-message" />
            {draft.edited ? <Txt v="small" tone="muted">{q.editedNote}</Txt> : null}
            {offerBrief ? (
              <>
                <Choice multi legend={t.enquiry.title} value={attached ? ["yes" as const] : []} onChange={() => set({ attach: !attached })} options={[{ value: "yes" as const, title: t.enquiry.attachOption, text: t.enquiry.attachOptionText }]} testID="quote-attach" />
                {attached ? <Disclosure title={t.enquiry.show} testID="quote-attach-show">{attachment ? <BriefLines brief={brief} /> : <Txt tone="muted">{t.enquiry.nothing}</Txt>}</Disclosure> : null}
                {attached ? <Button kind="plain" icon="pen" title={t.enquiry.change} onPress={() => router.push(`/project/${project.id}/enquiry`)} /> : null}
              </>
            ) : null}
          </>
        ) : null}
        {key === "choose" ? (
          <>
            <Choice legend={q.service} value={values.service} onChange={(v) => set({ service: v })} options={SERVICES.map((v) => ({ value: v, title: serviceName(v) }))} error={error("service")} testID="quote-service" />
            <Choice legend={c.inquiry.platform} value={values.platform} onChange={(v) => set({ platform: v })} options={QUOTE_OPTIONS.platform.map((v) => ({ value: v as string, title: c.inquiry.platforms[v] }))} error={error("platform")} testID="quote-platform" />
            <Choice legend={c.inquiry.budget} hint={c.inquiry.budgetNote} value={values.budget_range} onChange={(v) => set({ budget: v })} options={QUOTE_OPTIONS.budget_range.map((v) => ({ value: v as string, title: c.inquiry.budgets[v] }))} error={error("budget_range")} testID="quote-budget" />
            <Choice legend={c.inquiry.timeline} value={values.timeline} onChange={(v) => set({ timeline: v })} options={QUOTE_OPTIONS.timeline.map((v) => ({ value: v as string, title: c.inquiry.timelines[v] }))} error={error("timeline")} testID="quote-timeline" />
            <Field label={`${c.inquiry.website} (${t.common.optional})`} hint={c.inquiry.websiteHint} value={values.website_url} onChangeText={(website) => set({ website })} keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={LIMITS.websiteUrl.max} error={error("website_url")} testID="quote-website" />
          </>
        ) : null}
        {key === "contact" ? (
          <>
            <Notice>{q.contactNote}</Notice>
            <Field label={c.form.name} value={contact.name} onChangeText={(name) => type({ name })} autoComplete="name" textContentType="name" maxLength={LIMITS.name.max} error={error("name")} testID="quote-name" />
            <Field label={c.form.company} value={contact.company} onChangeText={(company) => type({ company })} autoComplete="organization" maxLength={LIMITS.company.max} error={error("company")} testID="quote-company" />
            <Field label={c.form.email} hint={c.form.emailHint} value={contact.email} onChangeText={(email) => type({ email })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" maxLength={LIMITS.email.max} error={error("email")} testID="quote-email" />
            <Field label={`${c.form.phone} (${t.common.optional})`} value={contact.phone} onChangeText={(phone) => type({ phone })} keyboardType="phone-pad" autoComplete="tel" maxLength={LIMITS.phone.max} error={error("phone")} testID="quote-phone" />
            <LinkRow title={q.privacyRead} external onPress={() => external(siteUrl("privacy", locale))} />
            <Choice multi value={contact.privacy ? ["yes" as const] : []} onChange={() => type({ privacy: !contact.privacy })} options={[{ value: "yes" as const, title: `${c.form.privacy} ${c.form.privacyLink}${c.form.privacySuffix}` }]} error={error("privacy_acknowledged")} testID="quote-privacy" />
          </>
        ) : null}
        {key === "send" ? (
          <>
            <Txt v="subheading">{q.finalCheck}</Txt>
            <Card>
              <KeyValue label={q.recipient} value={publicData.company.legalName} />
              <KeyValue label={q.server} value={appConfig.apiUrl.replace(/^https?:\/\//, "")} />
              <KeyValue label={q.service} value={serviceName(values.service)} />
              <KeyValue label={c.inquiry.platform} value={values.platform ? c.inquiry.platforms[values.platform as keyof typeof c.inquiry.platforms] : "–"} />
              <KeyValue label={c.inquiry.budget} value={values.budget_range ? c.inquiry.budgets[values.budget_range as keyof typeof c.inquiry.budgets] : "–"} />
              <KeyValue label={c.inquiry.timeline} value={values.timeline ? c.inquiry.timelines[values.timeline as keyof typeof c.inquiry.timelines] : "–"} />
              <KeyValue label={c.form.name} value={contact.name} />
              <KeyValue label={c.form.company} value={contact.company} />
              <KeyValue label={c.form.email} value={contact.email} />
              {contact.phone ? <KeyValue label={c.form.phone} value={contact.phone} /> : null}
            </Card>
            <Card><Txt v="label">{q.message}</Txt><Txt v="small" tone="secondary">{message}</Txt></Card>
            {attachment && briefRefused ? (
              <Notice
                tone="warning"
                title={t.enquiry.refused}
                action={(
                  <>
                    <Button kind="secondary" title={t.enquiry.asText} onPress={asText} testID="quote-brief-as-text" />
                    <Button kind="plain" title={t.enquiry.without} onPress={() => set({ attach: false })} testID="quote-brief-without" />
                  </>
                )}
              >
                {t.enquiry.refusedText}
              </Notice>
            ) : attachment ? <Card testID="quote-brief"><Txt v="subheading">{t.enquiry.title}</Txt><BriefLines brief={brief} /></Card> : null}
            <Notice tone="warning">{q.createsRecord}</Notice>
          </>
        ) : null}
      </Wizard>
    </>
  );
});
