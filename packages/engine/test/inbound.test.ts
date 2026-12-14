// spec/engine/index.md, "Story: Attribute replies and honor opt-outs"
import { expect, test } from "vitest";
import { classifyReply } from "../src/inbound.ts";

type Kind = ReturnType<typeof classifyReply>;
type Message = Parameters<typeof classifyReply>[0];

test.each<[Kind, string, Partial<Message>]>([
  ["away", "Back Monday. Unsubscribe from automated updates.", { headers: { "AuTo-SubmitteD": " Auto-Replied " } }],
  ["away", "Thanks for reaching out.", { headers: { Precedence: "auto_reply" } }],
  ["away", "Please remove me.", { headers: { "X-AutoRespond": "Yes" } }],
  ["away", "Reply STOP if urgent.", { subject: "Automatic reply: away" }],
  ["away", "I’m currently on parental leave.", {}],
  ["away", "Thank you for your message. I am currently away.", {}],
  ["stop", "Please unsubscribe me.", { headers: { "Auto-Submitted": "no", "X-Auto-Response-Suppress": "All" } }],
  ["stop", "", { subject: "OPT-OUT" }],
  ["stop", "Please remove\r\nme from your mailing list.", {}],
  ["stop", "STOP\nSent from my phone", {}],
  ["neutral", "I tried https://example.test/unsubscribe and unsubscribe@example.test", {}],
  ["neutral", "To end alerts, reply\nSTOP", {}],
  ["stop", "I wrote on Monday. STOP.\nOn Tuesday, Jo wrote: Sounds good!", {}],
  ["positive", "Sounds great, count me in!", { channel: "work_email", headers: { "X-Auto-Response-Suppress": "OOF" } }],
  ["report", "", { headers: { "Feedback-Type": "abuse", "Auto-Submitted": "auto-generated" } }],
  ["minor", "Please stop.", { subject: "I'm 16" }],
])("recognizes %s from mail metadata and body %j", (expected, text, fields) => {
  expect(classifyReply({ channel: "email", text, ...fields })).toBe(expected);
});

test.each<[Kind, string, Partial<Message>]>([
  ["bounce", "550 5.1.1 Recipient address rejected", { headers: { "Auto-Submitted": "auto-generated" } }],
  ["bounce", "Mailbox full", { headers: { Status: "5.2.2" } }],
  ["bounce", "Final-Recipient: rfc822; nobody@example.test\r\nAction: failed\r\nStatus: 5.1.1", {}],
  ["bounce", "", { subject: "Delivery Status Notification (Failure)" }],
  ["bounce", "Unknown recipient", { from: "Postmaster <postmaster@example.test>" }],
  ["delay", "", { subject: "Delivery Status Notification (Delay)" }],
  ["delay", "Final-Recipient: rfc822; a@example.test\nAction: delayed", {}],
  ["delay", "Delivery incomplete — mailbox temporarily full (4.2.2)", { channel: "gmail_local" }],
  ["delay", "Retry scheduled", { headers: { "Diagnostic-Code": "smtp; 451 4.7.1 Try again later" } }],
  ["delay", "Mail notice\n-----Original Message-----\nDiagnostic-Code: smtp; 4.2.2 try again later", { from: "MAILER-DAEMON@mx.example.test" }],
  ["positive", "Count me in! My mailbox is full, so please text me the link.", {}],
  ["positive", "Sounds good! We're at 550 Broadway, running v5.1.0.", { subject: "Re: 450 Park Ave" }],
  ["neutral", "That page does not exist. Try again later.", {}],
  ["neutral", "Status: 550 Broadway is available.", {}],
  ["neutral", "550 5.1.1 user unknown", { channel: "sms" }],
])("distinguishes %s from conversational delivery language in %j", (expected, text, fields) => {
  expect(classifyReply({ channel: "email", text, ...fields })).toBe(expected);
});

test.each([
  "\r\n-----Original Message-----\r\nReply STOP to opt out.",
  "\nBegin forwarded message:\nUnsubscribe me.",
  "\n___________\nFrom: Customer <a@example.test>\nSent: Tuesday\nI'm 16.",
  "\nFrom: Team\nDate: Friday\nTo: Sam\nCc: Lee\nSubject: Update\nNo thanks",
  " On Mon, Dec 7, 2026 at 2:30 PM,\nAlex <alex@example.test> wrote: Unsubscribe me.",
  "\n> Automatic reply: out of office\n> 550 5.1.1 User unknown\n> Please remove me",
  "\n-- \nUnsubscribe",
  "\nSent by the AI assistant. Reply STOP at any time or unsubscribe: https://example.test/remove",
  "\nUnsubscribe instantly: https://example.test/leave or reply STOP.",
  "\nReply STOP to opt out.",
])("ignores email history and footers in %j", history => {
  expect(classifyReply({ channel: "gmail_local", text: "Yes, send the link!" + history })).toBe("positive");
  expect(classifyReply({ channel: "email", text: history })).toBe("neutral");
});

test("keeps the new opt-out even when the previous message was positive", () => {
  expect(classifyReply({ channel: "email", text: "Please stop.\nOn Friday, Jo wrote:\n> Yes, let's talk!" })).toBe("stop");
});

test.each([
  "STOP", "Stop all", "STOOOP!!!", "ＳＴＯＰ", "s\u200btOp", "S T O P", "optout", "REVOKE",
  "S.T.O.P.", "Could you please stop?", "I already said 'stop'.", "I never want to hear from you.",
  "Cancel please", "END", "quit", "No more texts", "Wrong number", "I already said STOP!",
  "Can you unsubscribe me?", "Take me off your list", "Don’t ever contact me again",
  "Please stop messaging us", "Never text me again", "Please delete my number",
  "I want you to stop", "Cease all communications", "Stop following up",
  "I no longer want to receive these messages.", "Don't stop by, but do stop emailing me.",
  "¡BAJA!", "Basta por favor", "No más mensajes", "Dame de baja", "Por favor no me escribas más.",
  "Dejen de enviarme mensajes", "Borra mi número", "Número equivocado", "No quiero recibir más textos.",
  "Désabonnez-moi, merci.", "Bitte abmelden", "Não me envie mais mensagens.",
])("recognizes a direct opt-out in %j", text => {
  expect(classifyReply({ channel: "sms", text })).toBe("stop");
});

test.each<[Kind, string]>([
  ["minor", "I’m 16, please stop emailing me."],
  ["minor", "I'm in 10th grade."],
  ["minor", "17F, is this open to me?"],
  ["minor", 'I told him "I’m 16"'],
  ["minor", "I was born in " + (new Date().getUTCFullYear() - 15)],
  ["minor", "Yes, I'm only seventeen."],
  ["minor", "17-year-old available Saturday"],
  ["minor", "16 y/o, send me the link"],
  ["minor", "I'm a minor."],
  ["minor", "Turning 18 next month"],
  ["minor", "I'm a high school junior and my dad is a coach."],
  ["minor", "Tengo 17 años"],
  ["neutral", "I’m 17 minutes away."],
  ["neutral", "I'm almost 15 miles away."],
  ["neutral", "My 17-year-old son will be there."],
  ["neutral", "I am a high school teacher."],
  ["neutral", "My daughter is 15 years old."],
  ["neutral", "I am 18 years old."],
  ["neutral", 'I’m 25. A former teammate once said, "I’m 17."'],
  ["report", "I reported you for spam."],
  ["report", "I'm blocking you."],
  ["report", "I’ll report this as spam."],
  ["neutral", "I'm not reporting you."],
  ["neutral", "I reported this issue to support."],
  ["neutral", "Reported revenue was flat."],
  ["report", "Fuck off."],
  ["objection", "Is this spam?"],
  ["objection", "Yes, but are you a bot?"],
  ["objection", "How did you get my email?"],
  ["objection", "I’m interested, how much will it cost?"],
  ["objection", "How does it work?"],
  ["decline", "No, thank you."],
  ["decline", "No thanks, who gave you my number?"],
  ["decline", "Not interested. What is this?"],
  ["decline", "No, not now."],
  ["decline", "Nope"],
  ["decline", "We're not a good fit."],
  ["decline", "Wrong person, I left the company."],
  ["decline", "No gracias."],
  ["decline", "No me interesa."],
  ["positive", "I'm not interested in events, but updates yes."],
  ["positive", "No, thanks needed, I’d love to join."],
  ["positive", "Can we talk next week?"],
  ["positive", "No problem!"],
  ["positive", "That works for me."],
  ["positive", "Yes, private meeting details."],
  ["objection", "Yes, but how did you get my private information?"],
  ["objection", "Yes, private meeting. What about my privacy?"],
  ["positive", "Sí, claro."],
  ["positive", "👍"],
  ["neutral", "Am I the wrong person, or should I ask someone else?"],
  ["neutral", "No thanks?"],
  ["neutral", "What does unsubscribe mean?"],
  ["neutral", "Where is the unsubscribe link?"],
  ["neutral", "How do I opt out?"],
  ["neutral", "Don't unsubscribe me."],
  ["neutral", "Never text me after 9pm."],
  ["neutral", "Can we stop by on Friday?"],
  ["neutral", "My friend wants me to stop texting."],
  ["neutral", "Stop it haha that's amazing!"],
  ["neutral", "No quiero darme de baja."],
  ["neutral", "I'm not not interested."],
  ["neutral", "Sure, but only if my colleague agrees."],
  ["neutral", "I'm not ready to join."],
  ["neutral", "Si tengo tiempo."],
  ["neutral", "Yes, maybe."],
  ["neutral", "Yeah no."],
  ["neutral", "If I say yes, what happens?"],
  ["neutral", "Tal vez"],
  ["neutral", "Yes?"],
  ["neutral", "..."],
  ["neutral", ""],
])("classifies a human reply as %s for %j", (expected, text) => {
  expect(classifyReply({ channel: "social", text })).toBe(expected);
});

test.each([
  "I declined your invitation.", "I’ve already declined your connection request.",
  "I rejected the LinkedIn invite.", "I’m declining your invitation to connect.",
  "Sorry, I won't accept your LinkedIn connection request.", "I do not wish to connect with you.",
  "I declined your request to connect. Please respect my decision.",
  "I declined your invitation, thanks.", "Thank you, but I declined your connection request.",
  "I declined your invitation, please respect my decision.", 'I already said “No thanks.”',
])("recognizes a direct LinkedIn refusal in %j", text => {
  expect(classifyReply({channel:"linkedin",text})).toBe("decline");
});

test.each([
  "I did not decline your invitation.", "I never declined your connection request.",
  "My colleague declined your invitation.", 'My colleague wrote, “I declined your invitation.”',
  '"I declined your invitation." was the example.', "> I declined your invitation.",
  "Do you think I declined your invitation?", "What if I declined your connection request?",
  "I declined your invitation to speak at the conference.", "I declined your invitation?",
  'My colleague forwarded a note: “I decline your invitation.”', "> I decline your invitation.",
  "I did not decline your invitation, thank you.",
])("keeps an unconfirmed LinkedIn refusal out of suppression for %j", text => {
  expect(classifyReply({channel:"linkedin",text})).toBe("neutral");
});

test("invitation wording alone does not opt out a recipient on unrelated channels", () => {
  expect(classifyReply({channel:"email",text:"I declined your invitation."})).toBe("neutral");
});
