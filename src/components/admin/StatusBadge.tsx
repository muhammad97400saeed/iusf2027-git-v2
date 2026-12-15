import { CircleCheck, CircleDot, CircleX, Clock, PencilLine } from "lucide-react";
import type { SubmissionStatus } from "@/lib/data/types";

const STYLE: Record<SubmissionStatus, { cls: string; Icon: typeof CircleDot }> = {
  submitted: { cls: "bg-brand-100 text-brand-800", Icon: CircleDot },
  under_review: { cls: "bg-accent-100 text-accent-700", Icon: Clock },
  accepted: { cls: "bg-verdigris-100 text-verdigris-700", Icon: CircleCheck },
  rejected: { cls: "bg-danger-50 text-danger-700", Icon: CircleX },
  needs_revision: { cls: "bg-[#fdf0e1] text-[#8a4b0f]", Icon: PencilLine },
};

/** Status is always shown with an icon + words, never colour alone. */
export function StatusBadge({ status, label }: { status: SubmissionStatus; label: string }) {
  const { cls, Icon } = STYLE[status] ?? STYLE.submitted;
  return (
    <span className={`badge ${cls}`}>
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}
