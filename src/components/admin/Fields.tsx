import type { ActionState } from "@/lib/action-state";

type Common = {
  name: string;
  label: string;
  hint?: string;
  state?: ActionState;
  className?: string;
};

export function Input({
  name,
  label,
  hint,
  state,
  className = "",
  id: idSuffix,
  ...rest
}: Common & React.InputHTMLAttributes<HTMLInputElement>) {
  const error = state?.fieldErrors?.[name];
  const id = `adm-${name}-${idSuffix ?? ""}`;
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label text-sm">
        {label}
      </label>
      <input id={id} name={name} className="input" aria-invalid={error ? true : undefined} {...rest} />
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}

export function Textarea({
  name,
  label,
  hint,
  state,
  className = "",
  rows = 4,
  id: idSuffix,
  ...rest
}: Common & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const error = state?.fieldErrors?.[name];
  const id = `adm-${name}-${idSuffix ?? ""}`;
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label text-sm">
        {label}
      </label>
      <textarea id={id} name={name} rows={rows} className="input !min-h-0" aria-invalid={error ? true : undefined} {...rest} />
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}

export function Checkbox({ name, label, defaultChecked, className = "" }: { name: string; label: string; defaultChecked?: boolean; className?: string }) {
  return (
    <label className={`inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm ${className}`}>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-4 accent-brand-700" />
      {label}
    </label>
  );
}

export function Select({
  name,
  label,
  options,
  className = "",
  id: idSuffix,
  ...rest
}: { name: string; label: string; options: { value: string; label: string }[]; className?: string } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const id = `adm-${name}-${idSuffix ?? ""}`;
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label text-sm">
        {label}
      </label>
      <select id={id} name={name} className="input" {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
