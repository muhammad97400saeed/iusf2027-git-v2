"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  CircleUser,
  ExternalLink,
  FileText,
  FolderKanban,
  GraduationCap,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Settings,
  Type,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { LanguageSwitcher } from "@/components/site/LanguageSwitcher";
import type { Permission } from "@/lib/data/types";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

type NavItem = { href: string; label: string; Icon: typeof FileText; need?: Permission[] };

export function AdminShell({
  locale,
  permissions,
  roleName,
  name,
  t,
  common,
  signOutAction,
  children,
}: {
  locale: Locale;
  permissions: Permission[];
  roleName: string;
  name: string;
  t: Dictionary["admin"];
  common: Dictionary["common"];
  signOutAction: (form: FormData) => Promise<void>;
  children: React.ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  const base = `/${locale}/admin`;
  const read: Permission[] = ["submissions.view_all", "submissions.review"];
  const groups: { label: string; items: NavItem[] }[] = [
    {
      label: t.nav.reviewGroup,
      items: [
        { href: base, label: t.nav.dashboard, Icon: LayoutDashboard },
        { href: `${base}/abstracts`, label: t.nav.abstracts, Icon: FileText, need: read },
        { href: `${base}/projects`, label: t.nav.projects, Icon: FolderKanban, need: read },
        { href: `${base}/reports`, label: t.nav.reports, Icon: BarChart3, need: ["reports.view"] },
      ],
    },
    {
      label: t.nav.contentGroup,
      items: [
        { href: `${base}/faculties`, label: t.nav.faculties, Icon: GraduationCap, need: ["faculties.manage"] },
        { href: `${base}/conference-themes`, label: t.nav.conferenceThemes, Icon: Layers, need: ["faculties.manage"] },
        { href: `${base}/content`, label: t.nav.content, Icon: Type, need: ["content.manage"] },
        { href: `${base}/committee`, label: t.nav.committee, Icon: Users, need: ["content.manage"] },
      ],
    },
    {
      label: t.nav.systemGroup,
      items: [
        { href: `${base}/settings`, label: t.nav.settings, Icon: Settings, need: ["settings.manage"] },
        { href: `${base}/users`, label: t.nav.users, Icon: UserCog, need: ["users.manage"] },
        { href: `${base}/roles`, label: t.nav.roles, Icon: KeyRound, need: ["users.manage"] },
        { href: `${base}/audit`, label: t.nav.audit, Icon: ScrollText, need: ["audit.view"] },
      ],
    },
  ];
  const allowed = (i: NavItem) => !i.need || i.need.some((p) => permissions.includes(p));
  const isActive = (href: string) => (href === base ? pathname === base : pathname.startsWith(href));

  const nav = (
    <nav className="flex flex-col gap-6" aria-label={t.title}>
      {groups.map((g) => {
        const items = g.items.filter(allowed);
        if (!items.length) return null;
        return (
          <div key={g.label}>
            <p className="px-3 text-xs font-medium text-brand-200">{g.label}</p>
            <ul className="mt-2 space-y-0.5">
              {items.map(({ href, label, Icon }) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={isActive(href) ? "page" : undefined}
                    className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-brand-100 hover:bg-brand-800 aria-[current=page]:bg-brand-700 aria-[current=page]:text-white"
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="space-y-3 border-t border-brand-800 pt-4 text-sm">
      <div className="px-3">
        <p className="truncate font-medium text-white">{name}</p>
        <p className="text-xs text-brand-200">{roleName}</p>
      </div>
      <Link
        href={`${base}/account`}
        aria-current={pathname.startsWith(`${base}/account`) ? "page" : undefined}
        className="flex items-center gap-3 rounded-md px-3 py-2 text-brand-100 hover:bg-brand-800 aria-[current=page]:bg-brand-700 aria-[current=page]:text-white"
      >
        <CircleUser className="size-4" aria-hidden="true" />
        {t.nav.account}
      </Link>
      <Link href={`/${locale}`} className="flex items-center gap-3 rounded-md px-3 py-2 text-brand-100 hover:bg-brand-800">
        <ExternalLink className="size-4" aria-hidden="true" />
        {t.nav.viewSite}
      </Link>
      <form action={signOutAction}>
        <input type="hidden" name="locale" value={locale} />
        <button type="submit" className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-brand-100 hover:bg-brand-800">
          <LogOut className="size-4" aria-hidden="true" />
          {common.signOut}
        </button>
      </form>
    </div>
  );

  return (
    <div className="min-h-dvh bg-brand-50/70 lg:grid lg:grid-cols-[16rem_1fr]">
      <div className="hidden bg-brand-950 lg:block">
      <aside className="sticky top-0 flex h-dvh flex-col justify-between overflow-y-auto p-4">
        <div>
          <Link href={base} className="mb-8 block px-3 pt-2 text-lg font-semibold text-white">
            {t.title}
          </Link>
          {nav}
        </div>
        {footer}
      </aside>
      </div>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-white px-4 lg:px-8">
          <button
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-md hover:bg-brand-50 lg:hidden"
            aria-expanded={open}
            aria-controls="admin-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
            <span className="sr-only">{open ? common.close : common.menu}</span>
          </button>
          <span className="font-semibold lg:hidden">{t.title}</span>
          <div className="ms-auto">
            <LanguageSwitcher locale={locale} label={common.switchLanguage} ariaLabel={common.switchLanguageLabel} />
          </div>
        </header>
        {open && (
          <div id="admin-menu" className="fixed inset-x-0 bottom-0 top-14 z-40 flex flex-col justify-between overflow-y-auto bg-brand-950 p-4 lg:hidden">
            {nav}
            {footer}
          </div>
        )}
        <main id="main" className="px-4 py-8 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}

export function PageHeader({ title, intro, actions }: { title: string; intro?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        <h1 className="text-2xl font-semibold text-brand-900 md:text-3xl">{title}</h1>
        {intro && <p className="mt-2 max-w-[70ch] text-sm text-muted">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Forbidden({ message }: { message: string }) {
  return (
    <div className="card max-w-xl p-8" role="alert">
      <p className="font-medium text-danger-700">{message}</p>
    </div>
  );
}
