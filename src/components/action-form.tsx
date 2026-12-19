"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/lib/action";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

export function SubmitButton({ children, className = "btn-primary" }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? "Kuting..." : children}
    </button>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  if (!state) return null;
  if (state.error) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{state.error}</p>;
  if (state.message) return <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{state.message}</p>;
  return null;
}

/**
 * Server amali bilan ishlaydigan forma: xatolarni ko'rsatadi, yuborilayotganda
 * tugmani bloklaydi (ikki marta bosilishining oldini oladi).
 */
export function ActionForm({
  action,
  children,
  submitLabel = "Saqlash",
  submitClassName,
  resetOnSuccess = false,
  confirmText,
  className = "flex flex-col gap-3",
}: {
  action: Action;
  children: React.ReactNode;
  submitLabel?: string;
  submitClassName?: string;
  resetOnSuccess?: boolean;
  confirmText?: string;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
    >
      {children}
      <FormMessage state={state} />
      <div>
        <SubmitButton className={submitClassName}>{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
