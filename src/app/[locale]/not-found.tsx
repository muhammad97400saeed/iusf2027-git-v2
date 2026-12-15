import { NotFoundContent } from "@/components/site/NotFoundContent";
import en from "@/lib/i18n/dictionaries/en";
import ar from "@/lib/i18n/dictionaries/ar";

export default function NotFound() {
  return (
    <main id="main">
      <NotFoundContent strings={{ en: en.notFound, ar: ar.notFound }} />
    </main>
  );
}
