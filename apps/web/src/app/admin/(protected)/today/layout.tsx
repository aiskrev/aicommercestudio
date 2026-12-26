import type { Metadata } from "next";

import { todayTexts } from "@/i18n/admin/today";
import { getAdminLocale } from "@/lib/admin-locale";

export async function generateMetadata(): Promise<Metadata> {
  return { title: todayTexts[await getAdminLocale()].title };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
