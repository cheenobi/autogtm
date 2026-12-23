// spec/engine/wave.md, "Reach two companies in one wave"
import type { Driver, Options } from "../../gen/engine__wave.conformance.ts";
import type { Contact, Event, Person } from "../../gen/engine__wave.ts";
import { isSuppressed } from "../../src/contacts.vibe";
import { dayMs, firm, outreach, product } from "../outreach-fixture.vibe";

const west = "west.example", east = "east.example";
const ids: Record<Person, string> = { Ana: "ana", Ben: "ben", Cat: "cat" };
let world = start();
let afterStop = 0;

function start() {
  const next = outreach();
  next.open();
  for (const domain of [west, east]) next.change({ op: "company", ...firm(domain) });
  next.add({ id: "ana", domain: west, authority: "buyer" });
  next.add({ id: "ben", domain: west, authority: "champion" });
  next.add({ id: "cat", domain: east, authority: "buyer" });
  return next;
}

const table = () => world.w.tables(product);
const replies = (id: string, type: "bounce" | "human") => table().replies.list().some(row =>
  (type === "bounce" ? row.type === "bounce" : row.human && row.type !== "stop") && world.sent(id).some(action => action.packet.id === row.actionId));
const stopped = (id: string) => table().replies.list().some(row => row.type === "stop" &&
  world.sent(id).some(action => action.packet.id === row.actionId)) ||
  !replies(id, "bounce") && isSuppressed(table(), table().contacts.get(id).profiles);
const times = (names: Person[]) => names.flatMap(who => world.sent(ids[who]).map(row => row.verifiedAt ?? 0));
const left = (at: number, days: number) => Math.max(0, days - Math.floor((world.w.now() - at) / dayMs));

function contact(who: Person): Contact {
  const id = ids[who];
  const mail = world.sent(id);
  return { firsts: Math.min(1, mail.length), followups: Math.max(0, mail.length - 1), replied: replies(id, "human"), stopped: stopped(id),
    bounced: replies(id, "bounce"), due: mail.length ? left(mail[0].verifiedAt ?? 0, 14) : 0 };
}

export const options: Options = { keys: ["wave"], steps: 45 };
export const driver: Driver = {
  reset() {
    world.w.close();
    world = start();
    afterStop = 0;
  },
  dispatch(_key, event: Event) {
    if (event.type === "day") {
      world.advance();
      return "accepted";
    }
    const id = ids[event.who];
    if (event.type === "send") {
      const late = stopped(id);
      const accepted = world.send(id);
      if (accepted && late) afterStop++;
      return accepted ? "accepted" : "refused";
    }
    if (event.type !== "stop" && !world.sent(id).length) return "refused";
    world[event.type](id);
    return "accepted";
  },
  observe() {
    const companies = { west: times(["Ana", "Ben"]), east: times(["Cat"]) };
    const wait = (list: number[]) => list.length ? left(Math.max(...list), 2) : 0;
    const recent = (list: number[]) => list.filter(at => world.w.now() - at < 2 * dayMs).length;
    return { ana: contact("Ana"), ben: contact("Ben"), cat: contact("Cat"), west: wait(companies.west), east: wait(companies.east),
      westRecent: recent(companies.west), eastRecent: recent(companies.east), afterStop };
  },
};
