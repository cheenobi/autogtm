import type { ComponentProps } from "react";
import { cn, field } from "../lib/cn.vibe";

export type TextareaProps = Omit<ComponentProps<"textarea">, "children"> & {
  /** Marks the value as refused, visibly and through `aria-invalid`. */
  invalid?: boolean;
};

/** A text field of several lines that grows with what it holds. Name it with a `Label` or `aria-label`. */
export function Textarea({ invalid = false, className, ...props }: TextareaProps) {
  return <textarea aria-invalid={invalid || undefined} className={cn(field, "field-sizing-content min-h-9 resize-y py-2", className)} {...props} />;
}
