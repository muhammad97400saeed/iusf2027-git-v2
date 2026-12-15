import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { CommitteeEditor } from "@/components/admin/Editors";
import type { CommitteeMember } from "@/lib/data/types";

export default async function CommitteeAdmin({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale).admin;
  const { supabase, allowed } = await requireAdminPage(locale, "content.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const { data } = await supabase.from("committee_members").select("*").order("group_key", { ascending: false }).order("sort_order");
  return (
    <>
      <PageHeader title={t.committee.title} intro={t.committee.intro} />
      <CommitteeEditor locale={locale} members={(data ?? []) as CommitteeMember[]} t={t} />
    </>
  );
}
