"use client";

import { createContext, type ReactNode, useContext } from "react";

import { NO_FLAGS, type SiteFlags } from "@/lib/site-flags";

export interface ServerSwitches {
  flags: SiteFlags;
  configurator: boolean;
}

const Switches = createContext<ServerSwitches>({ flags: NO_FLAGS, configurator: false });

/**
 * What the server knew about the switches when it made the page. The first render uses it, so a part that is on is in the
 * HTML and nothing moves when the page becomes interactive. A page built into the image knows nothing (all off); the
 * pages with optional parts are made again at runtime (`revalidate`). The answer of the endpoints still has the last word.
 */
export function SwitchesProvider({ flags, configurator, children }: ServerSwitches & { children: ReactNode }) {
  return <Switches value={{ flags, configurator }}>{children}</Switches>;
}

export const useServerSwitches = () => useContext(Switches);
