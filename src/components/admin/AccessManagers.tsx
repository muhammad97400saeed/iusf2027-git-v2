"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { Input, Select, Textarea } from "./Fields";
import { createAdmin, updateAdmin } from "@/actions/admin/users";
import { createRole, deleteRole, saveRole } from "@/actions/admin/roles";
import { changePassword } from "@/actions/admin/auth";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth/password";
import { format, pick } from "@/lib/i18n/config";
import type { AdminRoleRow } from "@/lib/data/types";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

type AdminT = Dictionary["admin"];

export interface PermissionRow {
  key: string;
  group_key: string;
  label_en: string;
  label_ar: string;
  grantable: boolean;
  sort_order: number;
}

export interface AdminListRow {
  user_id: string;
  email: string;
  full_name: string | null;
  role: string;
  is_active: boolean;
  must_change_password: boolean;
  last_sign_in_at: string | null;
  last_sign_in_label: string;
}

// ---------------------------------------------------------------- admin users
export function UsersManager({
  locale,
  users,
  roles,
  currentUserId,
  t,
}: {
  locale: "en" | "ar";
  users: AdminListRow[];
  roles: AdminRoleRow[];
  currentUserId: string;
  t: AdminT;
}) {
  const u = t.users;
  const [mode, setMode] = useState<"invite" | "password">("invite");
  const roleOptions = roles.map((r) => ({ value: r.key, label: pick(r, "name", locale) }));
  return (
    <div className="space-y-6">
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[880px] text-sm">
          <thead className="text-muted">
            <tr className="border-b border-line">
              <th className="px-4 py-3 text-start font-medium">{u.fullName}</th>
              <th className="px-4 py-3 text-start font-medium">{u.role}</th>
              <th className="px-4 py-3 text-start font-medium">{u.status}</th>
              <th className="px-4 py-3 text-start font-medium">{u.lastSignIn}</th>
              <th className="px-4 py-3 text-end font-medium">{u.actions}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => {
              const self = user.user_id === currentUserId;
              return (
                <tr key={user.user_id} className="border-b border-line align-top last:border-0">
                  <td className="px-4 py-3">
                    <span className="font-medium">{user.full_name || "—"}</span>
                    {self && <span className="badge ms-2 bg-brand-100 text-brand-800">{u.you}</span>}
                    <span className="block text-muted ltr-isolate">{user.email}</span>
                  </td>
                  <td className="px-4 py-3">
                    {self ? (
                      <span>{roleOptions.find((r) => r.value === user.role)?.label ?? user.role}</span>
                    ) : (
                      <ActionForm action={updateAdmin} locale={locale} hidden={{ user_id: user.user_id, intent: "role" }} className="flex items-center gap-2">
                        <label className="sr-only" htmlFor={`role-${user.user_id}`}>
                          {u.role}
                        </label>
                        <select id={`role-${user.user_id}`} name="role" defaultValue={user.role} className="input !min-h-9 !py-1 text-sm">
                          {roleOptions.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                        <SubmitButton className="btn btn-secondary btn-sm">{t.content.save}</SubmitButton>
                      </ActionForm>
                    )}
                  </td>
                  <td className="space-y-1 px-4 py-3">
                    <span className={`badge ${user.is_active ? "bg-verdigris-100 text-verdigris-700" : "bg-brand-100 text-muted"}`}>
                      {user.is_active ? u.active : u.inactive}
                    </span>
                    {user.must_change_password && <span className="badge block w-fit bg-accent-100 text-accent-700">{u.mustChange}</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{user.last_sign_in_label}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-1">
                      <ActionForm action={updateAdmin} locale={locale} hidden={{ user_id: user.user_id, intent: "reset" }} messagePosition="none">
                        <SubmitButton className="btn btn-quiet btn-sm">{u.sendReset}</SubmitButton>
                      </ActionForm>
                      {!self && (
                        <>
                          {!user.must_change_password && (
                            <ActionForm action={updateAdmin} locale={locale} hidden={{ user_id: user.user_id, intent: "require_change" }} messagePosition="none">
                              <SubmitButton className="btn btn-quiet btn-sm">{u.requireChange}</SubmitButton>
                            </ActionForm>
                          )}
                          <ActionForm action={updateAdmin} locale={locale} hidden={{ user_id: user.user_id, intent: user.is_active ? "deactivate" : "activate" }}>
                            <SubmitButton className="btn btn-quiet btn-sm">{user.is_active ? u.deactivate : u.activate}</SubmitButton>
                          </ActionForm>
                          <ActionForm action={updateAdmin} locale={locale} hidden={{ user_id: user.user_id, intent: "remove" }} confirm={u.removeConfirm}>
                            <SubmitButton className="btn btn-quiet btn-sm !text-danger-700">{u.remove}</SubmitButton>
                          </ActionForm>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className="card p-6" aria-labelledby="add-admin">
        <h2 id="add-admin" className="mb-4 text-lg font-semibold text-brand-900">
          {u.add}
        </h2>
        <ActionForm action={createAdmin} locale={locale} resetOnSuccess className="space-y-5">
          {(state) => (
            <>
              <div className="grid gap-4 md:grid-cols-3">
                <Input name="full_name" label={u.fullName} state={state} />
                <Input name="email" label={u.email} type="email" required state={state} dir="ltr" />
                <Select name="role" label={u.role} defaultValue="reviewer" options={roleOptions} />
              </div>
              <fieldset>
                <legend className="field-label text-sm">{u.mode}</legend>
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  {(["invite", "password"] as const).map((m) => (
                    <label key={m} className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                      <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="size-4 accent-brand-700" />
                      {m === "invite" ? u.modeInvite : u.modePassword}
                    </label>
                  ))}
                </div>
              </fieldset>
              {mode === "password" && (
                <Input
                  name="password"
                  label={u.password}
                  hint={u.passwordHint}
                  type="text"
                  minLength={PASSWORD_MIN_LENGTH}
                  maxLength={PASSWORD_MAX_LENGTH}
                  required
                  state={state}
                  dir="ltr"
                  autoComplete="off"
                  className="max-w-md"
                />
              )}
              <div className="flex justify-end">
                <SubmitButton>{u.create}</SubmitButton>
              </div>
            </>
          )}
        </ActionForm>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- roles
const GROUP_ORDER = ["submissions", "content", "reports", "system"] as const;

export function RoleEditor({
  locale,
  role,
  permissions,
  granted,
  people,
  t,
}: {
  locale: "en" | "ar";
  role: AdminRoleRow;
  permissions: PermissionRow[];
  granted: string[];
  people: number;
  t: AdminT;
}) {
  const r = t.rolesPage;
  const isSuper = role.key === "super_admin";
  const grouped = GROUP_ORDER.map((g) => ({ g, items: permissions.filter((p) => p.group_key === g) })).filter((x) => x.items.length);
  return (
    <section className="card p-6" aria-labelledby={`role-${role.key}-h`} id={`role-${role.key}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`role-${role.key}-h`} className="text-lg font-semibold text-brand-900">
            {pick(role, "name", locale)}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {role.is_system ? r.builtIn : r.custom} — <span className="ltr-isolate">{role.key}</span> —{" "}
            {people === 1 ? r.peopleOne : format(r.people, { n: people })}
          </p>
          {pick(role, "description", locale) && <p className="mt-2 max-w-[70ch] text-sm">{pick(role, "description", locale)}</p>}
        </div>
      </div>
      {isSuper ? (
        <p className="flex items-center gap-2 rounded-md bg-brand-50 px-4 py-3 text-sm font-medium text-brand-900">
          <Lock className="size-4" aria-hidden="true" />
          {r.allPermissions}
        </p>
      ) : (
        <ActionForm action={saveRole} locale={locale} hidden={{ key: role.key }} className="space-y-5">
          {(state) => (
            <>
              {!role.is_system && (
                <div className="grid gap-4 md:grid-cols-2">
                  <Input name="name_en" id={role.key} label={r.nameEn} defaultValue={role.name_en} required state={state} dir="ltr" />
                  <Input name="name_ar" id={role.key} label={r.nameAr} defaultValue={role.name_ar} required state={state} dir="rtl" />
                  <Textarea name="description_en" id={role.key} label={r.descriptionEn} defaultValue={role.description_en} rows={2} dir="ltr" />
                  <Textarea name="description_ar" id={role.key} label={r.descriptionAr} defaultValue={role.description_ar} rows={2} dir="rtl" />
                </div>
              )}
              <div className="grid gap-5 md:grid-cols-2">
                {grouped.map(({ g, items }) => (
                  <fieldset key={g}>
                    <legend className="mb-1 text-sm font-semibold text-brand-900">{r.groups[g]}</legend>
                    <ul className="space-y-1">
                      {items.map((p) => (
                        <li key={p.key}>
                          <label className={`flex min-h-9 items-start gap-2 text-sm ${p.grantable ? "cursor-pointer" : "text-muted"}`}>
                            <input
                              type="checkbox"
                              name="permissions"
                              value={p.key}
                              defaultChecked={granted.includes(p.key)}
                              disabled={!p.grantable}
                              className="mt-0.5 size-4 accent-brand-700"
                            />
                            <span>
                              {pick(p, "label", locale)}
                              {!p.grantable && <span className="ms-1 text-xs">({r.reserved})</span>}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                ))}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <SubmitButton>{r.save}</SubmitButton>
              </div>
            </>
          )}
        </ActionForm>
      )}
      {!role.is_system && (
        <ActionForm action={deleteRole} locale={locale} hidden={{ key: role.key }} confirm={r.deleteConfirm} className="mt-3 flex justify-end">
          <SubmitButton className="btn btn-quiet btn-sm !text-danger-700">{r.delete}</SubmitButton>
        </ActionForm>
      )}
    </section>
  );
}

export function CreateRoleForm({ locale, roles, t }: { locale: "en" | "ar"; roles: AdminRoleRow[]; t: AdminT }) {
  const r = t.rolesPage;
  return (
    <section className="card p-6" aria-labelledby="create-role">
      <h2 id="create-role" className="mb-4 text-lg font-semibold text-brand-900">
        {r.createTitle}
      </h2>
      <ActionForm action={createRole} locale={locale} resetOnSuccess className="space-y-4">
        {(state) => (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              <Input name="key" label={r.key} hint={r.keyHint} required pattern="[a-z][a-z0-9_]{1,40}" state={state} dir="ltr" autoComplete="off" />
              <Input name="name_en" label={r.nameEn} required state={state} dir="ltr" />
              <Input name="name_ar" label={r.nameAr} required state={state} dir="rtl" />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Textarea name="description_en" label={r.descriptionEn} rows={2} dir="ltr" />
              <Textarea name="description_ar" label={r.descriptionAr} rows={2} dir="rtl" />
            </div>
            <Select
              name="copy_from"
              label={r.copyFrom}
              defaultValue=""
              className="max-w-sm"
              options={[
                { value: "", label: r.noPermissions },
                ...roles.filter((x) => x.key !== "super_admin").map((x) => ({ value: x.key, label: pick(x, "name", locale) })),
              ]}
            />
            <div className="flex justify-end">
              <SubmitButton>{r.create}</SubmitButton>
            </div>
          </>
        )}
      </ActionForm>
    </section>
  );
}

// ---------------------------------------------------------------- my account
export function ChangePasswordForm({ locale, t }: { locale: string; t: AdminT }) {
  return (
    <ActionForm action={changePassword} locale={locale} resetOnSuccess className="space-y-4" messagePosition="top">
      {(state) => (
        <>
          <Input name="current" label={t.account.current} type="password" autoComplete="current-password" required state={state} dir="ltr" />
          <Input
            name="password"
            label={t.reset.password}
            hint={t.reset.hint}
            type="password"
            autoComplete="new-password"
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={PASSWORD_MAX_LENGTH}
            required
            state={state}
            dir="ltr"
          />
          <Input
            name="confirm"
            label={t.reset.confirm}
            type="password"
            autoComplete="new-password"
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={PASSWORD_MAX_LENGTH}
            required
            state={state}
            dir="ltr"
          />
          <SubmitButton>{t.account.submit}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
