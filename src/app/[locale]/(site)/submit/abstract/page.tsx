import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { FormPage } from "@/components/forms/FormPage";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ faculty?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: getDictionary(locale).forms.abstractTitle };
}

export default async function SubmitAbstractPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { faculty } = await searchParams;
  return <FormPage kind="abstract" locale={locale} facultySlug={typeof faculty === "string" ? faculty : undefined} />;
}
