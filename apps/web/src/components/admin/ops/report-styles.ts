import type { ReportStyles } from "@/components/reports/ValueReportView";

/** The admin pages are always dark and do not use the site's colour tokens. */
export const ADMIN_REPORT_STYLES: ReportStyles = {
  card: "rounded-lg border border-white/[0.08] p-4",
  strong: "text-white",
  text: "text-slate-300",
  muted: "text-slate-400",
  note: "border-amber-400/30 bg-amber-400/10 text-amber-100",
};
