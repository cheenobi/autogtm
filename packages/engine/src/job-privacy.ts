// spec/engine/index.md, "Story: Discover open roles on a public job board"
// spec/engine/index.md, "Keep the same watched posting private across revisions"
const personal = /@|%40|&(?:#0*64|#x0*40|commat);|https?:|www\.|record:|\(at\)|(?:\p{N}[\s().+-]*){8}|[\p{Cc}\p{Cf}<>]|\b(?:password|passcode|api[ _-]?key|bearer|token|secret|social security|passport|birth(?:day)?|dob)\b/iu;
const traits = /\b(?:aged?|years? old|(?:under|over) \d+|gender|sex(?:ual orientation)?|male|female|wom[ae]n|m[ae]n|non ?binary|transgender|gay|lesbian|bisexual|lgbt\w*|pregnan\w*|disabilit\w*|disabled|veterans?|marital status|family status)\b/iu;
const background = /\b(?:ethnic\w*|race|racial|african american|hispanic|latino|latina|asian|(?:white|black) (?:only|applicants?|candidates?)|religio\w*|christian|muslim|jewish|hindu|nationality|national origin|citizenship|ancestry|caste)\b/iu;
export function safeJobText(s: string) {
  const words = s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return !personal.test(s.normalize("NFKC")) && !traits.test(words) && !background.test(words) && !/^(?:white|black)$/u.test(words);
}
