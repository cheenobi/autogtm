// spec/engine/index.md, "Story: Discover open roles on a public job board"
// spec/engine/index.md, "Keep the same watched posting private across revisions"
import { roleReviewFinding } from "../gen/engine.ts";
import { safeJobText } from "./job-privacy.ts";

const uncertain = /\b(?:no|never|not|without|excluding|none|neither|nor|optional|unnecessary|\w+n['’]t|cannot|instead of|rather than|nice[ \p{Pd}]to[ \p{Pd}]haves?|bonus|preferred|a plus)\b/iu;
const contact = /\b(?:contact|reach out|e[ -]?mail|telephone|phone|call me|call us|address|postcode|zip code|P\.?O\.? box|whatsapp|telegram|linkedin|slack|https?|url|link|website|fax|authorization|credential\w*|signature|passphrase|access key|session id)\b|\b\d{1,6}\s+(?:[\p{L}\d.-]+\s+){1,5}(?:st|street|avenue|ave|road|rd|drive|dr|blvd|boulevard|lane|way|place|plaza)\b|(?:\p{N}[\s().+-]*){7}|(?:[a-z0-9-]+\.)+(?:com|org|io|net|co|test|example)\b|(?:sk-|gh[pousr]_|xox[baprs]-)[a-z0-9_-]{8,}/iu;
const boilerplate = /\b(?:privacy|equal opportunity|affirmative action|EEO\w*|non[- ]?discrimination|accommodation\w*|protected|personal (?:data|information)|how to apply|apply (?:now|here|at)|guarantee\w*|previous instructions|ignore (?:all|the|previous)|system prompt)\b/iu;
const task = /^(?:[-*•–—]\s*|\d+[.)]\s*)?(?:build|design|maintain|test|use|develop|lead|own|work|improve|run|manage|create|ship|deliver|support|collaborate|partner|drive|implement|analy[sz]e|write|document|coordinate|operate|translate|plan|define|review|conduct|help|provide|ensure|produce|identify|research|scale|debug|architect|mentor|grow|shape|craft|execute|sell|resolve|organize|source|hire|measure|communicate|monitor|prepare|optimi[sz]e|integrate|troubleshoot|evaluate)\b/iu;
const duty = /\b(?:you['’](?:ll|ve)|you (?:will|have|are|bring|can|own|must|should|would)|your (?:work|role|responsibilities)|in this role|responsible for|experienced? (?:with|in|building|using|working)|years? of experience|proficie\w* (?:in|with)|knowledge of|ability to|familiar\w* with|required|requirements?|must have)\b/iu;
const heading = /^(?:(?:key|core|main|your|minimum|technical|role|required|basic|essential) )?(?:responsibilities|duties|requirements|qualifications|skills|must[ \p{Pd}]haves?|what you(?:['’]ll| will) (?:do|own|bring)|what we(?:['’]re| are) looking for|who you are|about the role)(?: at [\p{L} -]{1,48})?[:.]?$/iu;
const optional = /^(?:(?:optional|preferred|bonus)(?: (?:technical )?(?:skills?|points?|experience|qualifications?|requirements?|knowledge|extras?))?|nice[ \p{Pd}]to[ \p{Pd}]haves?(?: skills?)?|not required(?: but (?:helpful|preferred|a plus))?|a plus)[:.]?$/iu;
const footer = /^(?:benefits|compensation|perks|about us|our mission|about the company|apply|location|how to apply|diversity|privacy|equal opportunity|salary)\b/iu;
const boundary = /\s+·\s+|(?<=[.!?])(?<!\b(?:e\.g|i\.e|etc|vs|incl)\.)\s+/iu;
const budget = 600;

export function roleDescription(job: { title: string; department: string | null; location: string | null; fact: string }) {
  const prefix = [job.title, job.department, job.location].filter(Boolean).join(" · ") + " · ";
  return job.fact.startsWith(prefix) ? job.fact.slice(prefix.length) : "";
}

export function mention(body: string, matches: (sentence: string) => boolean) {
  const hits = body.split(boundary).filter(matches);
  return hits.find(line => uncertain.test(line)) ?? hits.at(0);
}

export function findingStatus(excerpt?: string) {
  return roleReviewFinding(!!excerpt, false, uncertain.test(excerpt ?? ""));
}

function paragraphs(text: string) {
  const visible = text.replace(/<!--[\s\S]*?-->/gu, "\0")
    .replace(/<(script|style|template|noscript|a)\b[^>]*>[\s\S]*?<\/\1\s*>/giu, "\0")
  if (/<(?:script|style|template|noscript|a)\b/iu.test(visible)) return [];
  return visible.replace(/<\/?(?:p|ul|ol|li|div|section|h[1-6]|br|hr)\s*\/?>/giu, "\n")
    .replace(/<\/?(?:strong|em|b|i|u|span|code)>/giu, "")
    .replace(/<[^<>]*>/gu, "\0").replace(/\r\n?/gu, "\n").split("\n");
}

export function roleExcerpt(text: string, skills: readonly string[]) {
  const candidates = new Map<string, { priority: number; position: number }>();
  const terms = skills.map(term => term.normalize("NFKC").toLowerCase());
  let position = 0;
  let skip = false;
  let section = false;
  for (const paragraph of paragraphs(text)) {
    const block = paragraph.replace(/[ \t]+/gu, " ").trim();
    if (!block) continue;
    if (heading.test(block)) { section = true; skip = false; continue; }
    const label = block.replaceAll("\0", "").trim();
    if (optional.test(label) || (uncertain.test(label) && label.endsWith(":"))) skip = true;
    if (skip) continue;
    if (footer.test(block)) { section = false; continue; }
    for (const line of block.split(boundary)) {
      position++;
      if (line.length < 4 || line.length > budget || !safeJobText(line) || /&(?:#\w+|[a-z]+);/iu.test(line)) continue;
      const normalized = line.normalize("NFKC");
      if (contact.test(normalized) || boilerplate.test(normalized)) continue;
      const specific = task.test(line) || duty.test(line);
      if (!specific && !(section && line.split(/\s+/u).length >= 4)) continue;
      const preferred = terms.some(term => normalized.toLowerCase().includes(term));
      if (!candidates.has(line)) candidates.set(line, { priority: uncertain.test(line) ? 0 : preferred ? 1 : specific ? 2 : 3, position });
    }
  }
  const chosen = new Set<string>();
  let remaining = budget;
  for (const rank of [0, 1, 2, 3]) for (const [line, { priority }] of candidates) {
    if (priority !== rank || line.length > remaining) continue;
    chosen.add(line);
    remaining -= line.length + 3;
  }
  let result = "";
  let prior = 0;
  for (const [line, item] of candidates) if (chosen.has(line)) {
    const contiguous = item.position === prior + 1 && /[.!?]$/u.test(result);
    result += (result ? contiguous ? " " : " · " : "") + line;
    prior = item.position;
  }
  return result;
}
