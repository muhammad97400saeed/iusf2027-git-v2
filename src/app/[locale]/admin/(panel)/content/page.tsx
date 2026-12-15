import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { ContentBlockForm } from "@/components/admin/Editors";
import { CONTENT_TOKENS } from "@/lib/content";
import type { ContentBlock } from "@/lib/data/types";

export default async function ContentAdmin({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale).admin;
  const { supabase, allowed } = await requireAdminPage(locale, "content.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const { data } = await supabase.from("content_blocks").select("*").order("sort_order");
  const blocks = (data ?? []) as ContentBlock[];
  const groups = [...new Set(blocks.map((b) => b.group_name))];
  const groupLabel = (g: string) => (t.content.groups as Record<string, string>)[g] ?? g;
  return (
    <>
      <PageHeader title={t.content.title} intro={t.content.intro} />
      <div className="space-y-10">
        {groups.map((g) => (
          <section key={g} aria-labelledby={`group-${g}`}>
            <h2 id={`group-${g}`} className="mb-3 text-lg font-semibold text-brand-900">{groupLabel(g)}</h2>
            <div className="space-y-4">
              {blocks.filter((b) => b.group_name === g).map((b) => (
                <ContentBlockForm key={b.key} locale={locale} block={b} t={t} tokens={CONTENT_TOKENS.join("  ")} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
