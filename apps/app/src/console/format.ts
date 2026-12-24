export function when(moment: number | string | null, withTime = false): string {
  const at = typeof moment === "string" ? Date.parse(moment) : moment ?? 0;
  if (!Number.isFinite(at) || at <= 0) return typeof moment === "string" && moment ? moment : "Date not recorded";
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(at);
}

export function formatMoney(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 });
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
