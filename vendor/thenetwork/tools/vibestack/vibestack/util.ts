/** Parse a TOML string array value (e.g. `members = [...]`) under a matching `[section]`. */
export function parseTomlStringArray(content: string, sectionHeaderRe: RegExp, keyName: string): string[] {
  const lines = content.split(/\r?\n/);
  let inSection = false;
  let collecting = false;
  let buffer = "";
  const results: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    if (line.startsWith("[")) {
      if (collecting) break;
      inSection = sectionHeaderRe.test(line);
      continue;
    }
    if (!inSection) continue;
    if (!collecting) {
      const m = new RegExp(`^${keyName}\\s*=\\s*(.*)$`).exec(line);
      if (!m) continue;
      collecting = true;
      buffer = m[1]!;
    } else {
      buffer += ` ${line}`;
    }
    if (collecting && buffer.includes("]")) {
      const slice = buffer.slice(0, buffer.indexOf("]") + 1);
      for (const strMatch of slice.matchAll(/["']([^"']+)["']/g)) {
        const val = strMatch[1]!.trim().replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
        if (val) results.push(val);
      }
      collecting = false;
      buffer = "";
    }
  }
  return results;
}
