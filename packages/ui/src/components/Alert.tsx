import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn.vibe";

const alertVariants = cva("flex flex-wrap items-center gap-2.5 rounded-panel px-5 py-3 font-semibold", {
  variants: { variant: { ok: "bg-ok-wash text-ok", warn: "bg-warn-wash text-warn", destructive: "bg-destructive-wash text-destructive" } },
  defaultVariants: { variant: "warn" },
});

const circle = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z";
const tones = {
  ok: { name: "Done", path: `${circle} M8 12l3 3 5-6` },
  warn: { name: "Warning", path: "M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3z M12 9v4 M12 17h.01" },
  destructive: { name: "Error", path: `${circle} M15 9l-6 6 M9 9l6 6` },
};

export type AlertProps = ComponentProps<"div"> & VariantProps<typeof alertVariants>;

/** A message about what just happened, led by its tone's icon. `warn` and `destructive` interrupt a screen reader; `ok` waits its turn. */
export function Alert({ variant = "warn", className, children, ...props }: AlertProps) {
  const tone = tones[variant ?? "warn"];
  return (
    <div role={variant === "ok" ? "status" : "alert"} className={cn(alertVariants({ variant }), className)} {...props}>
      <svg role="img" aria-label={tone.name} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
        <title>{tone.name}</title>
        <path d={tone.path} />
      </svg>
      {children}
    </div>
  );
}
