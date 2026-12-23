// spec/engine/index.md, "Story: Run a local prospecting pipeline"
import type { ComponentProps } from "react";

export function Input({ type = "text", autoComplete = "off", ...props }: ComponentProps<"input">) {
  return <input type={type} autoComplete={autoComplete} {...props} />;
}
