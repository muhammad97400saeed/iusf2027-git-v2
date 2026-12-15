import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { SubmissionDetailView } from "@/components/admin/SubmissionDetailView";

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  return <SubmissionDetailView type="abstract" id={id} locale={locale} />;
}
