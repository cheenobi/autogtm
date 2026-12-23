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

const PROJECT_LABELS: Readonly<Record<string, string>> = {
  "alpha-phone": "Alpha Phone",
  "the-network-vip": "The Network",
  "meat-proxy": "Meat Proxy",
  "slop-cash": "Slop.cash",
  "slop-tech": "Slop.tech",
};

export function formatProjectLabel(productId: string): string {
  return (
    PROJECT_LABELS[productId] ??
    productId
      .split(/[-_]+/u)
      .filter(Boolean)
      .map((part) => (part[0]?.toUpperCase() ?? "") + part.slice(1))
      .join(" ")
  );
}

export function formatChannelName(raw: string): string {
  const normalized = raw.trim().toLowerCase();
  const labels: Readonly<Record<string, string>> = {
    email: "Email",
    gmail: "Gmail",
    x: "X",
    linkedin: "LinkedIn",
    instagram: "Instagram",
    tiktok: "TikTok",
    luma: "Luma",
    reddit: "Reddit",
    github: "GitHub",
    hackernews: "Hacker News",
    youtube: "YouTube",
    facebook: "Facebook",
    discord: "Discord",
    apollo: "Apollo",
    instantly: "Instantly",
    "meta-ads": "Meta / X Ads",
    "x-ads": "X Ads",
    telegram: "Telegram",
    imessage: "iMessage",
    events: "Luma",
  };
  return labels[normalized] ?? raw;
}

export function formatDay(at: number | string): string {
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function firstName(name: string): string {
  return name.split(" ", 1)[0] ?? name;
}
