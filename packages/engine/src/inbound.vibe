interface ReplyInput {
  text: string;
  channel: string;
  subject?: string;
  from?: string;
  headers?: Record<string, string>;
}

type ReplyKind =
  | "positive" | "objection" | "decline" | "stop" | "bounce"
  | "delay" | "away" | "minor" | "report" | "neutral";

function normalize(text: string): string {
  return text.normalize("NFKD").toLowerCase()
    .replace(/[\p{Cf}\p{Mn}]/gu, "")
    .replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"')
    .replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").trim();
}

function stripHistory(text: string): string {
  return text
    .replace(/\bon (?:(?!\bon |\n\n).){1,320}?\bwrote:.*/s, "")
    .replace(/^ *begin forwarded message:.*/ms, "")
    .replace(/^ *-{2,} *(?:original message|forwarded message) *-{2,}.*$/ms, "")
    .replace(/^ *from: [^\n]+\n *(?:sent|date): [^\n]+\n *to: .*/ms, "")
    .replace(/^ *_{8,} *\n *from: [^\n]+\n *(?:sent|date): .*/ms, "")
    .replace(/^ *-- *\n.*|(?:^| )-{3,} *(?:sent by|unsubscribe|reply stop|powered by)\b.*/ms, "")
    .replace(/^ *>[^\n]*/gm, "")
    .replace(/\bsent by [^.\n]{1,80}\bai assistant\b[^.\n]*\.?/g, "")
    .replace(/\bunsubscribe(?: instantly)?: *https?:\/\/\S+(?: or reply stop)?/g, "")
    .replace(/\breply stop (?:(?:to|or) (?:opt[ -]?out|unsubscribe)|(?:at )?any ?time)(?: or unsubscribe: *\S+)?/g, "");
}

function authoredText(text: string): string {
  return text
    .replace(/\bhttps?:\/\/\S+|(?<![^\s<>])[^\s<>@]+@[^\s<>@]+/g, " ")
    .replace(/\b(?<!i )(?<!i already )(?:said|says|asked|wrote|replied|told me)[,:]? (?:"[^"]*"|'[^\n]*?'(?=\W|$))/g, "")
    .replace(/\s+/g, " ").trim();
}

const age = /(?:[1-9]|1[0-7]|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)/;
const measurement = / *(?:%|[:/]\d|(?:mins?|minutes?|blocks?|miles?|ft|feet|km|hours?|hrs?|days?|weeks?|months?|pm|am|dollars?|bucks?|percent|years? (?:away|into))\b)/;
const statedAge = new RegExp(
  String.raw`\b(?:i(?:'m|m| am)|aged? *[:=]?) *(?:(?:just|still|only|currently) )?${age.source}\b(?!${measurement.source})`,
);
const ageWithUnit = new RegExp(String.raw`\b${age.source}[ -]?(?:y[./]?o|(?:years?|yrs?)[ -]?old)\b`);
const birthday = new RegExp(
  String.raw`\b(?:turning|almost|nearly|about to (?:be|turn)|i turn) (?:${age.source}|18|eighteen)\b(?!${measurement.source})`,
);
const youthSignals = [
  statedAge, ageWithUnit, birthday,
  /^(?:(?:i'm|im|i am) )?1[0-7]\/?[fm]\b/,
  /\b(?:(?:i'm|im|i am) (?:still |only |just )?a minor|under[ -]?(?:18|eighteen)|not (?:yet )?(?:18|eighteen)|underage)\b/,
  /\b(?:soy menor|tengo (?:[1-9]|1[0-7]) anos)\b/,
  /\b(?:(?:high school|hs) (?:freshman|sophomore|junior|senior|student)|middle school student|(?:high|middle) schooler)\b(?! (?:teacher|coach|counselor))/,
  /\b(?:still|currently|i'm|im|i am|freshman|sophomore|junior|senior) in (?:high|middle) school\b/,
  /\b(?:(?:9|10|11|12)th[ -]grader|in (?:the )?(?:9|10|11|12)th grade)\b/,
];

function disclosesMinor(text: string): boolean {
  const own = text
    .replace(/\b(?:my|our) (?:child|kid|son|daughter|brother|sister|friend|student) (?:is )?(?:a )?(?:(?:\d\d?|[a-z]+)[ -]?(?:years?[ -]old|y\/?o)|under 18|a minor)\b/g, "")
    .replace(/\b(?:my|our) (?:\d\d?|[a-z]+)[ -]year[ -]old\b/g, "")
    .replace(/\b(?:not|never) (?:a minor|underage|under 18)\b/g, "");
  if (youthSignals.some(pattern => pattern.test(own))) return true;
  if (!/\b(?:born|dob|birth year|naci|class of|c\/o)\b/.test(own)) return false;
  const year = new Date().getUTCFullYear();
  const birth = /\b(?:born (?:in |on )?|dob: ?|birth year: ?|naci en )(?:\d\d?[-/]\d\d?[-/])?(\d{4})\b/.exec(own);
  if (birth && Number(birth[1]) <= year && year - Number(birth[1]) <= 18) return true;
  const graduation = /\b(?:class of|c\/o) '?(?:20)?(\d\d)\b/.exec(own);
  return !!graduation && 2000 + Number(graduation[1]) > year && !/\b(?:college|university|undergrad|mba|phd|grad)\b/.test(own);
}

function delivery(text: string, daemon: boolean, headers: ReadonlyMap<string, string>): "bounce" | "delay" | undefined {
  const status = headers.get("status") ?? /^status: *(\d\.\d+\.\d+)\b/m.exec(text)?.[1] ?? "";
  const action = headers.get("action") ?? /^action: *(failed|delayed)\b/m.exec(text)?.[1];
  if (/^5\.\d+\.\d+\b/.test(status)) return "bounce";
  if (/^4\.\d+\.\d+\b/.test(status)) return "delay";
  if (action === "failed") return "bounce";
  if (action === "delayed") return "delay";
  const diagnostic = headers.get("diagnostic-code");
  const framed = daemon || !!diagnostic || /\bdelivery-status\b/.test(headers.get("content-type") ?? "") ||
    /\b(?:delivery status notification|delivery incomplete|undelivered mail|mail delivery|returned mail|failure notice|remote server returned|smtp|diagnostic-code:|final-recipient:)/.test(text);
  const scan = diagnostic ? diagnostic + "\n" + text : text;
  if (/\b5\d\d[ -]+5\.\d+\.\d+\b/.test(scan) || (framed && /\b(?:5\.\d+\.\d+|55[0-4])\b/.test(scan))) return "bounce";
  if (/\b4\d\d[ -]+4\.\d+\.\d+\b/.test(scan) || (framed && /\b(?:4\.\d+\.\d+|45[0-2])\b/.test(scan))) return "delay";
  if (/\b(?:undeliverable|undelivered mail|delivery (?:has )?failed|message not delivered|permanent failure)\b|delivery status notification \(failure\)/.test(text)) return "bounce";
  if (/\b(?:address not found|user unknown|recipient(?: address)? rejected|mailbox unavailable|no such user|unrouteable address)\b/.test(text)) return "bounce";
  if (/\b(?:delivery incomplete|delivery delayed|mailbox full|over mail(?:box)? quota|temporarily deferred|temporary (?:delivery )?failure|greylisted|transient bounce|soft bounce)\b|delivery status notification \(delay\)/.test(text)) return "delay";
  if (framed && /\b(?:mailbox (?:is|temporarily) full|over quota|try again later|rate limit exceeded)\b/.test(text)) return "delay";
  if (daemon || (framed && /\bdoes not exist\b/.test(text))) return "bounce";
}

function automaticReply(subject: string, text: string, headers: ReadonlyMap<string, string>): boolean {
  const auto = headers.get("auto-submitted");
  const marked = /^(?:auto(?:matic)?[ -]*reply|vacation (?:reply|auto[ -]?responder))\b/;
  return (
    (!!auto && !/^no\b/.test(auto)) ||
    /\b(?:auto[-_ ]?reply|vacation)\b/.test(headers.get("precedence") ?? "") ||
    headers.get("x-autoreply") === "yes" || headers.get("x-autorespond") === "yes" ||
    marked.test(subject) || marked.test(text)
  );
}

function isAway(subject: string, text: string): boolean {
  return (
    /^(?:out of (?:the )?office|ooo|away from (?:the )?office|on (?:pto|vacation|leave))\b/.test(subject) ||
    /^(?:out of (?:the )?office|ooo)\b/.test(text) ||
    /\b(?:i'm|im|i am) (?:currently )?(?:ooo|out of (?:the )?office|away from (?:(?:the )?office|my desk)|on (?:pto|vacation|(?:parental |maternity |paternity )?leave|sabbatical)|traveling with limited)\b/.test(text) ||
    /\bthank(?:s| you) for your (?:email|message)[.!] (?:i'm|im|i am) (?:currently )?(?:away|out)\b/.test(text) ||
    /\b(?:automatic reply|auto[ -]?reply:|limited access to email|out of (?:the )?office until|will (?:respond|reply|return) (?:when i return|upon my return|on \w+))/.test(text)
  );
}

function isReport(text: string): boolean {
  return (
    /\b(?<!not )(?<!never )(?:(?:i'll|i will|going to|want to) report|reporting|reported|blocking|blocked) (?:you|this(?=$|[.!]| (?:as|to|message|account|email|spam)\b)|your (?:account|message|email))\b/.test(text) ||
    /\b(?:(?:flagged|marked|reported) (?:this )?as spam|spam complaint)\b/.test(text) ||
    /^(?:reported|blocked|reported and blocked|blocked and reported)[.!]*$/.test(text) ||
    /^(?:spam report|fuck off|fuck you|go to hell|you(?:'re| are) a (?:spammer|scammer))\b/.test(text)
  );
}

const stopCommand = /^(?:s+ ?t+ ?o+ ?p+(?: ?all)?|unsubscribe|cancel|end|quit|revoke|opt ?out|para|parar|alto|baja|cancelar|detener|basta|no mas)$/;
const courtesy = /\b(?:please|pls|plz|right now|now|just|already|thanks|thank you|thx|ty|rn|asap|immediately|for real|por ?favor|gracias|ahora|ya)\b/g;
const stopPhrases = [
  /\b(?:unsubscribe|opt[ -]?(?:me |us )?out|leave me alone|remove (?:me|us)|take (?:me|us) off|wrong number|i want out)\b/,
  /\b(?:stop|quit|cease) (?:texting|messaging|e-?mailing|contacting|calling|writing|bothering|spamming|sending|getting|receiving|reaching out|following up|it|this|already)\b/,
  /\b(?:stop|cease|no more) (?:all |any |further )?(?:contact|communications?|outreach|follow[- ]?ups?)\b/,
  /\b(?:do not|don'?t|never) (?:ever )?(?:contact|e-?mail|message|text|dm|sms|call|write to|reach out|send (?:me|us))\b/,
  /\b(?:stop|no more|enough|(?:do not|don'?t|no longer) want(?: to (?:get|receive))?)(?: (?:these|your|any|more|all|the|those)){0,3} (?:texts?|messages?|e-?mails?|calls?|notifications?|spam|sms|msgs?)\b/,
  /\b(?:delete|remove|erase|lose|forget|wipe|cancel|close|deactivate) (?:my|this) (?:(?:phone )?number|e?mail|address|account|profile|data|details|info|subscription|contact)\b/,
  /\b(?:never (?:ever )?want to hear from you|(?:do not|don'?t) want to hear from you (?:again|anymore|ever))\b/,
  /\bno me (?:escribas?|escriban|mandes?|manden|envies?|envien|contactes?|contacten|textees?|texteen|llames?|llamen)\b/,
  /\b(?:no (?:mas|quiero(?: recibir)?(?: mas)?) (?:mensajes|textos|correos)|numero equivocado)\b/,
  /\b(?:de(?:ja|je|jen) de|favor de no|quiero dejar de) (?:escribirme|enviarme|mandarme|contactarme|llamarme|molestarme|textearme|recibir)\b/,
  /\b(?:(?:darme|dame|dar|denme|deme) de baja|(?:elimina|borra|quita|saca)(?:me| mi (?:numero|cuenta|telefono)))\b/,
  /\b(?:desabonnez[ -]moi|ne me contactez plus|bitte abmelden|nicht mehr kontaktieren|nao me envie mais mensagens)\b/,
];

function requestsStop(text: string): boolean {
  if (!text) return false;
  if (/^s+[. ]*t+[. ]*o+[. ]*p+[.!]*$/.test(text)) return true;
  return text.split(/[.,;:!?]+|\b(?:but|however|and|pero)\b/).some(part => {
    const clause = part.replace(/[^\p{L}\p{N}' -]/gu, " ").replace(/\s+/g, " ").trim();
    const command = clause.replace(courtesy, "").replace(/[ -]+/g, " ").trim();
    if (stopCommand.test(command)) return true;
    if (/^stop (?:it|this)\b.{0,80}\b(?:love|lol|haha|lmao|amazing|cute|funny)\b/.test(clause)) return false;
    if (/\b(?:do not|don'?t|never|not|can'?t|cannot) (?:want (?:you )?to )?(?:stop|unsubscribe|opt|remove|delete|quit)\b/.test(clause)) return false;
    if (/\b(?:how (?:do|can) i|what does|if i|reply|text|say|type|she said|he said|they said) (?:stop|unsubscribe|opt[ -]?out)\b/.test(clause)) return false;
    if (/\b(?:she|he|they|my \w+) (?:wants?|needs?|asked|told) (?:me |you )?to (?:stop|unsubscribe|opt out)\b/.test(clause)) return false;
    if (/\b(?:unsubscribe|opt[ -]?out) (?:button|link|option)\b/.test(clause)) return false;
    if (/\b(?:no|nunca) (?:quiero (?:darme de baja|dejar de)|dejes? de|me des de baja)\b/.test(clause)) return false;
    if (/\b(?:text|call|message|contact|email|texting|calling|messaging|emailing|messages|texts)(?: me| us)? (?:before|after|until|between) (?:\d|noon|midnight|tomorrow)/.test(clause)) return false;
    if (/\b(?:i (?:already )?(?:said|(?:want|need|told|asked) you to)|(?:can|could|would) you(?: please)?) '?stop'?$/.test(clause)) return true;
    return stopPhrases.some(pattern => pattern.test(clause));
  });
}

const refusal = /\b(?:(?<!not )not interested|no thanks?(?! (?:needed|necessary))|no thank you|not a (?:good )?fit|wrong (?:person|contact)|hard pass|i'll pass|count me out|not for me|i (?:must )?decline|absolutely not|no gracias|no me interesa|no puedo)\b/;
const question = /^(?:am|is|are|was|were|do|does|did|can|could|will|would|shall|should|may|might|have|has|had|who|what|why|how|when|where|which|whose|whom)\b/;

function declines(text: string): boolean {
  if (/^(?:no+|nope|nah)(?:[ ,.!-]+not (?:now|right now|today|yet))?[ .!]*$/.test(text)) return true;
  if (/\bbut\b[^.!?]{0,80}\byes\b/.test(text)) return false;
  return text.replace(/\bno, (?=thank)/g, "no ").split(/(?<=[.!?]) /).some(sentence => {
    if (!sentence.includes("?")) return refusal.test(sentence);
    return sentence.split(/[,;:—–]/).slice(0, -1).some(part => !question.test(part.trim()) && refusal.test(part));
  });
}

const declinedRequest = /^(?:i(?:'ve| have)? (?:(?:already|just|previously) )?(?:declined|rejected|refused)|i(?:'m| am) (?:declining|rejecting)|i (?:won't|will not|can't|cannot|do not wish to|don't want to|do not want to) accept) (?:your|this|the) (?:linkedin )?(?:(?:connection )?(?:invitation|invite)(?: to connect)?|connection(?: request)?|request to connect)(?: on linkedin)?[.!;]*$/;
const refusedConnection = /^i(?: (?:do not|don't) (?:want|wish) to| won't| will not| prefer not to|'d rather not) connect(?: with you)?(?: on linkedin)?[.!;]*$/;

function declinesInvitation(text: string): boolean {
  return text.split(/(?<=[.!?;]) +/u).some(part => {
    const statement = part.trim().replace(/^(?:sorry|thank you|thanks|hello|hi)[, ]+(?:but )?/, "")
      .replace(/, *(?:thank you|thanks|please respect (?:that|my decision))[.!;]*$/u, "");
    return declinedRequest.test(statement) || refusedConnection.test(statement);
  });
}

const objections = [
  /\b(?:are you|is (?:this|that|it)) (?:an? )?(?:ai|bot|robot|automated|human|real)\b|\b(?:ai|bot)\?/,
  /\b(?:spam|scam|mlm|pyramid|phishing|legit|fake|sketchy|cold pitch)\b/,
  /\b(?:privacy|data|sell my info|phone number|scrape|tracking|private(?! (?:meeting|call|demo|tour|viewing)\b)|(?:how|where) did you (?:find|get) (?:me|my)|who gave you my)\b/,
  /\b(?:how much|cost|price|pricing|pay|subscription|fee|is (?:it|this|that) free|for free|free to join)\b/,
];
const positive = [
  /^(?:yes+|yeah|yep|yup|sure|ok(?:ay)?|absolutely|definitely|of course|for sure|no problem|interested|claro|dale|vale|por supuesto|me apunto|cuenta conmigo|con gusto)(?=$|[,.! ](?!\?))/,
  /^(?:link[?!.]*$|si(?=$|[,.!]| (?:claro|por favor|gracias))|(?:thanks|thank you|hi)[,! ]+yes\b)/,
  /\b(?:works for me|that works|i accept|glad to|i'd like that|would be delighted|go ahead|please do|looking forward to|let's go)\b/,
  /\b(?:sounds (?:great|good|interesting|awesome|cool|fun|perfect)|let'?s (?:chat|talk|connect|do it|meet)|love to|happy to|count me in|sign me up|ready to join|where do i join|can we talk|tell me more)\b/,
  /\b(?:send (?:me )?(?:the |a )?(?:link|details|invite)|open to (?:chatting|hearing|connecting|meeting)|(?:i'm|im|i am) (?:interested|down|in(?=$|[,.!]))|but [^.!?]{0,80}\byes)\b/,
  /^[👍👌✅🙌💯🔥🥳🎉🤙✔😍🤩🙋❤♥]+[.!]*$/u,
];

// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
export function replySignals(input: ReplyInput) {
  const headers = new Map(Object.entries(input.headers ?? {}).map(([key, value]) => [normalize(key), normalize(value)]));
  const mail = /^(?:email|work_email|gmail_local|gmail|mail|outlook)$/i.test(input.channel.trim());
  const daemon = /\b(?:mailer-daemon|postmaster|mail delivery subsystem)\b/i.test(input.from ?? "");
  const subject = authoredText(normalize(input.subject ?? ""));
  const raw = normalize(input.text);
  const body = mail ? stripHistory(raw) : raw;
  const text = authoredText(body);
  const minor = disclosesMinor(subject) || disclosesMinor(text);
  function primary(): ReplyKind {
    if (mail || daemon) {
      const result = delivery(subject + "\n" + (daemon ? raw : body), daemon, headers);
      if (result) return result;
      if (headers.get("feedback-type") === "abuse" || /\bfeedback-report\b/.test(headers.get("content-type") ?? "")) return "report";
    }
    if (automaticReply(subject, text, headers)) return "away";
    if (isReport(text) || isReport(subject)) return "report";
    if (requestsStop(text) || requestsStop(subject) || /^(?:stop|stop ?all)[.!]*\n/.test(body)) return "stop";
    const linkedin = input.channel.trim().toLowerCase() === "linkedin";
    const own = linkedin ? authoredText(stripHistory(raw)).replace(
      /"[^"]*"|(?<!\p{L})'[^'\n]*'(?=\W|$)/gu, (quote:string, index:number, source:string) =>
        /\bi (?:already )?(?:said|wrote|replied)[,:]? $/u.test(source.slice(0,index)) ? quote.slice(1,-1) : " ").trim() : text;
    if (linkedin && declinesInvitation(own)) return "decline";
    if (isAway(subject, text)) return "away";
    if (declines(own)) return "decline";
    if (objections.some(pattern => pattern.test(text))) return "objection";
    if (/\b(?:maybe|not sure|unsure|perhaps|depends|if|probably|idk|tal vez|quizas|not yet|don'?t|do not|can'?t|actually no|claro que no)\b/.test(text)) return "neutral";
    if (/\b(?:not (?:happy|ready|open|going) to|(?:yeah|yes|ok|sure)[ ,.!]+no)\b/.test(text)) return "neutral";
    if (positive.some(pattern => pattern.test(text))) return "positive";
    if (/\b(?:how does (?:it|this) work|what is (?:it|this)|more info)\b/.test(text)) return "objection";
    return "neutral";
  }
  const kind = primary();
  const type: ReplyKind = minor ? "minor" : kind;
  return { type, minorOptOut:minor && (kind === "stop" || kind === "report") };
}

// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
export function classifyReply(input: ReplyInput): ReplyKind {
  return replySignals(input).type;
}
