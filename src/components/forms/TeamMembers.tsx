"use client";

import { Crown, Plus, Trash2 } from "lucide-react";
import { format } from "@/lib/i18n/config";
import type { MemberInput } from "@/lib/validation/schemas";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { FieldError } from "./FieldError";

type FormsT = Dictionary["forms"];
type ErrorsT = Dictionary["errors"];

export function newMember(isLeader = false): MemberInput {
  return {
    key: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()),
    student_id: "",
    full_name: "",
    is_leader: isLeader,
  };
}

/**
 * Dynamic team list: add/remove members, edit ID + name, and pick exactly one
 * leader (radio group). The current leader is always spelled out above the list.
 */
export function TeamMembers({
  members,
  onChange,
  max,
  errors,
  t,
  e,
  errorText,
}: {
  members: MemberInput[];
  onChange: (members: MemberInput[]) => void;
  max: number;
  errors: Record<string, string>;
  t: FormsT;
  e: ErrorsT;
  errorText: (code: string | undefined) => string | undefined;
}) {
  const f = t.fields;
  const leaderIndex = members.findIndex((m) => m.is_leader);
  const leader = leaderIndex >= 0 ? members[leaderIndex] : null;
  const leaderLabel = leader
    ? leader.full_name.trim() || format(f.unnamedMember, { n: leaderIndex + 1 })
    : null;

  const update = (index: number, patch: Partial<MemberInput>) =>
    onChange(members.map((m, i) => (i === index ? { ...m, ...patch } : m)));

  const setLeader = (index: number) => onChange(members.map((m, i) => ({ ...m, is_leader: i === index })));

  const remove = (index: number) => {
    const next = members.filter((_, i) => i !== index);
    if (members[index]?.is_leader && next.length > 0 && !next.some((m) => m.is_leader)) next[0] = { ...next[0], is_leader: true };
    onChange(next);
  };

  const add = () => onChange([...members, newMember(members.length === 0)]);
  const listError = errorText(errors.members);

  return (
    <div>
      <p className="text-sm text-muted">{f.membersHint}</p>

      <p
        className={`mt-4 flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium ${
          leader ? "bg-verdigris-100 text-verdigris-700" : "bg-accent-100 text-accent-700"
        }`}
        aria-live="polite"
      >
        <Crown className="size-4 shrink-0" aria-hidden="true" />
        {leader
          ? format(f.currentLeader, { name: `${leaderLabel}${leader.student_id.trim() ? ` (${leader.student_id.trim()})` : ""}` })
          : e.leader_required}
      </p>

      <div id="f-members" tabIndex={-1} className="outline-none">
        {listError && <FieldError id="err-members">{listError}</FieldError>}
      </div>

      <ol className="mt-4 space-y-3">
        {members.map((m, i) => {
          const sidErr = errorText(errors[`members.${i}.student_id`]);
          const nameErr = errorText(errors[`members.${i}.full_name`]);
          const displayName = m.full_name.trim() || format(f.unnamedMember, { n: i + 1 });
          return (
            <li
              key={m.key}
              className={`rounded-lg border p-4 transition-colors md:p-5 ${
                m.is_leader ? "border-verdigris-600 bg-verdigris-100/40" : "border-line bg-white"
              }`}
            >
              <fieldset>
                <legend className="sr-only">{format(f.memberN, { n: i + 1 })}</legend>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-medium text-brand-900">{format(f.memberN, { n: i + 1 })}</span>
                  <div className="flex items-center gap-1">
                    <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-brand-50">
                      <input
                        type="radio"
                        name="team-leader"
                        className="size-4 accent-verdigris-600"
                        checked={m.is_leader}
                        onChange={() => setLeader(i)}
                        aria-label={format(f.makeLeader, { name: displayName })}
                      />
                      <span className={m.is_leader ? "font-medium text-verdigris-700" : "text-muted"}>{f.leader}</span>
                    </label>
                    {members.length > 1 && (
                      <button
                        type="button"
                        onClick={() => remove(i)}
                        className="inline-flex size-9 items-center justify-center rounded-md text-muted hover:bg-danger-50 hover:text-danger-700"
                        aria-label={format(f.removeMember, { n: i + 1 })}
                        title={format(f.removeMember, { n: i + 1 })}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
                  <div>
                    <label htmlFor={`f-members-${i}-student_id`} className="field-label text-sm">
                      {f.studentId} <span className="text-danger-700" aria-hidden="true">*</span>
                    </label>
                    <input
                      id={`f-members-${i}-student_id`}
                      className="input"
                      dir="ltr"
                      inputMode="text"
                      autoComplete="off"
                      maxLength={30}
                      value={m.student_id}
                      required
                      aria-invalid={sidErr ? true : undefined}
                      aria-describedby={sidErr ? `err-members-${i}-student_id` : undefined}
                      onChange={(ev) => update(i, { student_id: ev.target.value })}
                    />
                    {sidErr && <FieldError id={`err-members-${i}-student_id`}>{sidErr}</FieldError>}
                  </div>
                  <div>
                    <label htmlFor={`f-members-${i}-full_name`} className="field-label text-sm">
                      {f.fullName} <span className="text-danger-700" aria-hidden="true">*</span>
                    </label>
                    <input
                      id={`f-members-${i}-full_name`}
                      className="input"
                      dir="auto"
                      autoComplete="off"
                      maxLength={120}
                      value={m.full_name}
                      required
                      aria-invalid={nameErr ? true : undefined}
                      aria-describedby={nameErr ? `err-members-${i}-full_name` : undefined}
                      onChange={(ev) => update(i, { full_name: ev.target.value })}
                    />
                    {nameErr && <FieldError id={`err-members-${i}-full_name`}>{nameErr}</FieldError>}
                  </div>
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button type="button" onClick={add} disabled={members.length >= max} className="btn btn-secondary btn-sm">
          <Plus className="size-4" aria-hidden="true" />
          {f.addMember}
        </button>
        <span className="text-sm text-muted">
          {members.length === 1 ? f.memberCountOne : format(f.memberCount, { n: members.length })}
        </span>
        {max < 50 && <span className="text-sm text-muted">{format(f.memberLimit, { max })}</span>}
      </div>
    </div>
  );
}
