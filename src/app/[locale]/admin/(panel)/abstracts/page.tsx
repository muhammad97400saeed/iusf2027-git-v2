import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { SubmissionsList } from "@/components/admin/SubmissionsList";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <SubmissionsList type="abstract" locale={locale} searchParams={await searchParams} />;
}
