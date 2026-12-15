"use client";

import { useEffect } from "react";

const TEXT = {
  en: { title: "Something went wrong", text: "The page could not be loaded. Try again in a moment.", retry: "Try again" },
  ar: { title: "حدث خطأ", text: "تعذّر تحميل الصفحة. حاول مرة أخرى بعد قليل.", retry: "حاول مرة أخرى" },
};

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const locale = typeof document !== "undefined" && document.documentElement.lang === "ar" ? "ar" : "en";
  const t = TEXT[locale];
  return (
    <main id="main" className="container-page flex min-h-[60vh] flex-col items-start justify-center gap-4 py-24">
      <h1 className="text-3xl font-semibold">{t.title}</h1>
      <p className="text-md text-muted">{t.text}</p>
      {error.digest && <p className="text-xs text-muted ltr-isolate">Ref: {error.digest}</p>}
      <button type="button" onClick={reset} className="btn btn-primary mt-2">
        {t.retry}
      </button>
    </main>
  );
}
