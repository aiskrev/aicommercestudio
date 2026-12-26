import type { ToolRecord } from "@/data/projects";

/**
 * One press of "send". Every repeat carries the same key until the server gives a certain answer, so it finds the first
 * request instead of creating a second one. A random number, not a contact.
 */
export interface Operation {
  key: string;
  /** The date written in the text: a repeat has to have the same content. */
  composedAt: number;
}

/**
 * What the phone remembers about a sent request: no contacts, no message. "sending" is written before
 * the POST, so a request interrupted by closing the app is later shown as unknown, not as unsent.
 * `operation` is there only when the server can recognise a repeat. "received" is known from the refusal of a repeat
 * with other content: the first one exists, its number was lost with the answer.
 */
export type Sent =
  | { state: "sent"; reference: string; at: number }
  | { state: "received"; at: number }
  | { state: "sending" | "unknown"; at: number; operation?: Operation };
export interface QuoteDraft {
  sections?: string[];
  message?: string;
  edited?: boolean;
  service?: string;
  platform?: string;
  budget?: string;
  timeline?: string;
  website?: string;
  /** The project summary goes with the request. */
  attach?: boolean;
  sent?: Sent;
}

export const toQuoteDraft = (raw: unknown): QuoteDraft => (raw && typeof raw === "object" ? { ...(raw as QuoteDraft) } : {});
export function toSent(record: ToolRecord | undefined): Exclude<Sent, { state: "sending" | "unknown" }> | { state: "unknown"; at: number; operation?: Operation } | null {
  const sent = toQuoteDraft(record?.draft).sent;
  if (!sent) return null;
  if (sent.state === "sent" || sent.state === "received") return sent;
  const { operation } = sent;
  return { state: "unknown", at: sent.at, ...(typeof operation?.key === "string" && typeof operation.composedAt === "number" ? { operation } : {}) };
}
