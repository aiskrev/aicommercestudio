import { notFound } from "next/navigation";

import { Today } from "@/components/admin/Today";
import { crmFeatures } from "@/lib/crm-features";

export default async function AdminTodayPage() {
  if (!(await crmFeatures()).today) notFound();
  return <Today />;
}
