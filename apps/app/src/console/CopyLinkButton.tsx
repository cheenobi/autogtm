import { useState } from "react";

// spec/app/index.md, "Story: Browse the workspace"
export function CopyLinkButton({
  value,
  label,
  copied = "Copied",
  className = "rounded border border-input bg-background px-2 py-0.5 text-xs font-medium text-foreground hover:bg-accent",
}: { value: string; label: string; copied?: string; className?: string }) {
  const [result, setResult] = useState<{ value: string; label: string } | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setResult({ value, label: copied });
    } catch {
      setResult({ value, label: "Copy failed" });
    }
  };

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className={className}
    >
      {result?.value === value ? result.label : label}
    </button>
  );
}
