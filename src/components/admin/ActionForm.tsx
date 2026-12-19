"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { CircleAlert, CircleCheck } from "lucide-react";
import { initialActionState, type ActionState } from "@/lib/action-state";

type Action = (state: ActionState, form: FormData) => Promise<ActionState>;

/** Pending state of the enclosing ActionForm (useFormStatus only works with the action prop). */
const PendingContext = createContext<boolean | null>(null);

/**
 * Admin form bound to a server action through useActionState. Shows the
 * action's message inline (announced to screen readers) and can reset itself
 * after a successful create.
 *
 * The action is dispatched from onSubmit rather than the `action` prop: React
 * resets uncontrolled fields after every `action` submission, which would wipe
 * what the admin typed whenever the server reports a validation error.
 */
export function ActionForm({
  action,
  locale,
  children,
  className = "",
  resetOnSuccess = false,
  confirm,
  hidden,
  messagePosition = "bottom",
  encType,
  progressive = false,
}: {
  action: Action;
  locale: string;
  children: React.ReactNode | ((state: ActionState) => React.ReactNode);
  className?: string;
  resetOnSuccess?: boolean;
  confirm?: string;
  hidden?: Record<string, string>;
  messagePosition?: "top" | "bottom" | "none";
  encType?: "multipart/form-data";
  /**
   * Submit through the form's `action`, so it also works before the page has
   * hydrated (a click on a fresh page is sent to the server instead of
   * reloading it). Only for forms without fields to keep: React resets the
   * form after the action, and `confirm` is not asked.
   */
  progressive?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, initialActionState);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok && resetOnSuccess && state.ts) ref.current?.reset();
  }, [state, resetOnSuccess]);

  const message = state.ts > 0 && state.message && messagePosition !== "none" && (
    <p
      role="status"
      key={state.ts}
      className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium ${
        state.ok ? "bg-verdigris-100 text-verdigris-700" : "bg-danger-50 text-danger-700"
      }`}
    >
      {state.ok ? <CircleCheck className="size-4 shrink-0" aria-hidden="true" /> : <CircleAlert className="size-4 shrink-0" aria-hidden="true" />}
      {state.message}
    </p>
  );

  return (
    <form
      ref={ref}
      encType={encType}
      className={className}
      action={progressive ? formAction : undefined}
      onSubmit={
        progressive
          ? undefined
          : (e) => {
              e.preventDefault();
              if (pending) return;
              if (confirm && !window.confirm(confirm)) return;
              const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
              const data = new FormData(e.currentTarget, submitter ?? undefined);
              startTransition(() => formAction(data));
            }
      }
    >
      <PendingContext.Provider value={pending}>
      <input type="hidden" name="locale" value={locale} />
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {messagePosition === "top" && message}
      {typeof children === "function" ? children(state) : children}
      {messagePosition === "bottom" && message && <div className="mt-3">{message}</div>}
      </PendingContext.Provider>
    </form>
  );
}

export function SubmitButton({
  children,
  pendingLabel,
  className = "btn btn-primary",
  name,
  value,
  label,
  disabled = false,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
  name?: string;
  value?: string;
  /** Accessible name and tooltip, for buttons that show only an icon. */
  label?: string;
  disabled?: boolean;
}) {
  const status = useFormStatus();
  const fromForm = useContext(PendingContext);
  const pending = fromForm ?? status.pending;
  return (
    <button
      type="submit"
      className={className}
      disabled={pending || disabled}
      name={name}
      value={value}
      aria-label={label}
      title={label}
    >
      {pending && <span className="size-4 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden="true" />}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
