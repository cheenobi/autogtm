export function formatBytes(bytes: number | null): string {
  if (bytes === null) return "Not on disk";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

export function formatTimestamp(ms: number | null): string {
  if (ms === null || ms <= 0) return "Not recorded";
  return new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export function formatMoney(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function shortDigest(hex: string): string {
  if (hex.length <= 18) return hex;
  return `${hex.slice(0, 10)}...${hex.slice(-8)}`;
}

export function compactPath(fullPath: string): string {
  return fullPath.replace(/^\/Users\/[^/]+\//u, "~/").replace(/^\/home\/[^/]+\//u, "~/");
}

export function phaseToneClass(phase: string): string {
  switch (phase) {
    case "Approved":
    case "Confirmed":
      return "border-ok/30 bg-ok-wash text-ok";
    case "Draft":
    case "Reserved":
    case "Uncertain":
      return "border-warn/30 bg-warn-wash text-warn";
    case "Cancelled":
      return "border-destructive/30 bg-destructive-wash text-destructive";
    default:
      return "border-border bg-secondary text-secondary-foreground";
  }
}

export function connectionToneClass(state: "configured" | "missing" | "check-setting"): string {
  switch (state) {
    case "configured":
      return "border-ok/30 bg-ok-wash text-ok";
    case "check-setting":
      return "border-warn/30 bg-warn-wash text-warn";
    case "missing":
      return "border-border bg-muted text-muted-foreground";
  }
}

export function taskStatusToneClass(status: string): string {
  switch (status) {
    case "ready":
      return "border-ok/30 bg-ok-wash text-ok";
    case "available":
    case "leased":
      return "border-primary/30 bg-accent text-accent-foreground";
    case "blocked":
    case "stale":
    case "paused":
      return "border-destructive/30 bg-destructive-wash text-destructive";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}
