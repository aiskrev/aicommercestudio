"use client";

import { createContext, type ReactNode, useContext } from "react";

import type { CrmFeatures } from "@/lib/crm-today";

const Context = createContext<CrmFeatures>({ today: false, proposal_documents: false });

/** Which optional CRM parts are switched on. The API stays the authority: this only decides what is drawn. */
export function CrmFeaturesProvider({ value, children }: { value: CrmFeatures; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useCrmFeatures = () => useContext(Context);
