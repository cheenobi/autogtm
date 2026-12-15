import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn.vibe";

const alertVariants = cva("flex flex-wrap items-center gap-2.5 rounded-panel px-5 py-3 font-semibold", {
  variants: { variant: { ok: "bg-ok-wash text-ok", warn: "bg-warn-wash text-warn", destructive: "bg-destructive-wash text-destructive" } },
  defaultVariants: { variant: "warn" },
});

export type AlertProps = ComponentProps<"div"> & VariantProps<typeof alertVariants>;

/** A message about what just happened. `warn` and `destructive` interrupt a screen reader; `ok` waits its turn. */
export function Alert({ variant = "warn", className, ...props }: AlertProps) {
  return <div role={variant === "ok" ? "status" : "alert"} className={cn(alertVariants({ variant }), className)} {...props} />;
}
