import {
  Activity,
  BookOpen,
  BriefcaseBusiness,
  Cog,
  Cpu,
  FlaskConical,
  Globe,
  HeartPulse,
  Palette,
  Pill,
  Users,
  type LucideProps,
} from "lucide-react";
import type { FacultyIcon as IconName } from "@/lib/data/types";

/** Simple tooth outline (lucide has no dental icon). */
function Tooth(props: LucideProps) {
  const { size = 24, strokeWidth = 2, className, ...rest } = props;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...(rest as React.SVGProps<SVGSVGElement>)}
    >
      <path d="M7.5 3C5 3 3.5 5 3.5 7.5c0 2 .8 3.6 1.4 5.2.7 1.9.9 4 1.4 6 .3 1.3.9 2.3 1.9 2.3 1.2 0 1.5-1.4 1.8-2.8.3-1.5.8-3.2 2-3.2s1.7 1.7 2 3.2c.3 1.4.6 2.8 1.8 2.8 1 0 1.6-1 1.9-2.3.5-2 .7-4.1 1.4-6 .6-1.6 1.4-3.2 1.4-5.2C20.5 5 19 3 16.5 3c-1.7 0-2.8.9-4.5.9S9.2 3 7.5 3Z" />
    </svg>
  );
}

const MAP: Record<IconName, React.ComponentType<LucideProps>> = {
  cpu: Cpu,
  cog: Cog,
  activity: Activity,
  tooth: Tooth,
  pill: Pill,
  "heart-pulse": HeartPulse,
  briefcase: BriefcaseBusiness,
  palette: Palette,
  book: BookOpen,
  flask: FlaskConical,
  globe: Globe,
  users: Users,
};

export function FacultyIcon({ name, ...props }: { name: IconName | string } & LucideProps) {
  const Icon = MAP[name as IconName] ?? BookOpen;
  return <Icon aria-hidden="true" {...props} />;
}
