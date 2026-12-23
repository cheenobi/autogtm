// spec/app/index.md, "Story: Work one project from research to results"
import { useRef } from "react";
import type { PipelineView } from "./view.ts";

export interface Binding { readonly "data-story": string; readonly "data-quint": string }

export const prospect: Binding = {
  "data-story": 'spec/engine/index.md, "Story: Run a local prospecting pipeline"', "data-quint": "prospectDecision",
};

export const showOnMount = (element: HTMLElement | null) => { element?.scrollIntoView({ block: "nearest", inline: "center" }); };
export const focusOnMount = (element: HTMLElement | null) => { element?.focus(); };

export function useReturnFocus() {
  const lastRef = useRef("");
  return {
    returnTo: (key: string) => { lastRef.current = key; },
    opener: (key: string) => (element: HTMLElement | null) => {
      if (!element || lastRef.current !== key) return;
      lastRef.current = "";
      element.focus();
    },
  };
}

const clock = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
export const when = (at: number | null) => at === null || at <= 0 ? "Never" : clock.format(at) + " UTC";
export const day = (at: number) => new Date(at).toISOString().slice(0, 10);

const link = /https?:\/\/[^\s<>"')]+/gu;
export function knownPages(view: PipelineView, contactId: string) {
  const buyer = view.buyers.find(row => row.contactId === contactId);
  const domain = buyer?.domain ?? view.people.find(row => row.contactId === contactId)?.domain;
  const texts = [buyer?.evidence, view.companies.find(row => row.domain === domain)?.evidence,
    ...view.signals.filter(row => row.domain === domain).map(row => row.source)];
  return [...new Set(texts.flatMap(text => text?.match(link) ?? []))];
}
