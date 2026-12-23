export type ThemeSetting = "system" | "light" | "dark";

export function readTheme(): ThemeSetting {
  try {
    const saved = localStorage.getItem("color-scheme");
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(next: ThemeSetting): void {
  const { classList } = document.documentElement;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", next === "system" ? "light dark" : next);
  classList.remove("light", "dark");
  if (next !== "system") classList.add(next);
  try {
    if (next === "system") localStorage.removeItem("color-scheme");
    else localStorage.setItem("color-scheme", next);
  } catch {
    return;
  }
}
