// spec/app/index.md, "Approval covers the text on the screen"
const internalLine = /^\s*(?:Target|Subject|Claims|Route|Depends on|Needs (?:IR\/)?Legal Review|Needs IR Review)\s*:/iu;
const cleared = /^\s*Needs (?:IR\/Legal|Legal|IR) Review\s*:\s*NO\b/iu;
const open = /^\s*(?:Depends on|Needs (?:IR\/Legal|Legal|IR) Review)\s*:/iu;
const marker = /\[(?:OWNER|ENG|LEGAL|IR|PR|SALES|TODO|TBD)\b[^\]]*\]/iu;
const passed = /\[(?:IR|LEGAL) CLEAR\]/giu;
const firstReply = /(?:^|\n)[ \t]*(?:first\s*reply|reply\s*#?1)[ \t]*:[ \t]*/iu;

export interface PostText {
  readonly post: string;
  readonly firstReply: string;
  readonly internal: readonly string[];
  readonly unresolved: string;
}

export function readPost(body: string): PostText {
  const lines = body.split(/\r?\n/u);
  const hidden = (line: string) => internalLine.test(line) || marker.test(line);
  const internal = lines.filter(hidden).map(line => line.trim());
  const unresolved = internal.find(line => open.test(line) && !cleared.test(line) || marker.test(line.replace(passed, ""))) ?? "";
  const clean = lines.filter(line => !hidden(line)).join("\n").replace(/\n{3,}/gu, "\n\n").trim();
  const split = firstReply.exec(clean);
  return split
    ? { internal, unresolved, post: clean.slice(0, split.index).trim(), firstReply: clean.slice(split.index + split[0].length).trim() }
    : { internal, unresolved, post: clean, firstReply: "" };
}
