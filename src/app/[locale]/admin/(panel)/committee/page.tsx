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
  const { db, allowed } = await requireAdminPage(locale, "content.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const members = await db.committeeMember.findMany({ orderBy: [{ group_key: "desc" }, { sort_order: "asc" }] });
  return (
    <>
      <PageHeader title={t.committee.title} intro={t.committee.intro} />
      <CommitteeEditor locale={locale} members={members as CommitteeMember[]} t={t} />
    </>
  );
}
