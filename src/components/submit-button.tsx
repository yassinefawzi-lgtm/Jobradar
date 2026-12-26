"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({ children, pendingLabel, className = "btn btn-primary", disabled, ...rest }: React.ComponentProps<"button"> & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <button {...rest} className={className} disabled={disabled || pending} aria-busy={pending}>
      {pending ? (pendingLabel ?? "Un instant…") : children}
    </button>
  );
}
