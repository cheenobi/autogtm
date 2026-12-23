import { useState } from "react";

// spec/app/index.md, "Story: Browse the workspace"
export function CopyLinkButton({
  value,
  label,
  copied = "Copied",
  className = "rounded border border-input bg-background px-2 py-0.5 text-xs font-medium text-foreground hover:bg-accent",
}: { value: string; label: string; copied?: string; className?: string }) {
  const [result, setResult] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setResult(copied);
    } catch {
      setResult("Copy failed");
    }
  };

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className={className}
    >
      {result ?? label}
    </button>
  );
}
