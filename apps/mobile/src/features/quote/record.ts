import type { ToolRecord } from "@/data/projects";

/**
 * What the phone remembers about a sent request: no contacts, no message. "sending" is written before
 * the POST, so a request interrupted by closing the app is later shown as unknown, not as unsent.
 */
export type Sent = { state: "sent"; reference: string; at: number } | { state: "sending" | "unknown"; at: number };
export interface QuoteDraft { sections?: string[]; message?: string; edited?: boolean; service?: string; platform?: string; budget?: string; timeline?: string; website?: string; sent?: Sent }

export const toQuoteDraft = (raw: unknown): QuoteDraft => (raw && typeof raw === "object" ? { ...(raw as QuoteDraft) } : {});
export function toSent(record: ToolRecord | undefined): Sent | null {
  const sent = toQuoteDraft(record?.draft).sent;
  if (!sent) return null;
  return sent.state === "sent" ? sent : { state: "unknown", at: sent.at };
}
