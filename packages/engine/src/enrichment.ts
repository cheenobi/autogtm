// spec/engine/index.md, "Story: Enrich a selected professional through Apollo"
import { Schema as S } from "effect";
import { freshObservation, matchAllowed } from "../gen/engine.ts";
import { apolloEnrich, apolloSearch, startApolloEmulator, type ApolloCandidate } from "./apollo.ts";
import { day, isSuppressed, linkAliases } from "./contacts.ts";
import { fingerprint, type Ledger, parse, requireThat } from "./ledger.ts";
import { amount, id, label, text, type Tables } from "./records.ts";

const candidate = S.Struct({
  id, name: S.String, company: S.String, title: S.String, domain: S.String,
  linkedin: S.optionalKey(S.String), email: S.optionalKey(S.String), verified: S.Boolean,
});

const selected = S.Struct({ id, fingerprint: id, reviewer: label, adultConfirmed: S.Literal(true) });

function profiles(person: ApolloCandidate) {
  return { apollo: person.id, ...(person.linkedin ? { linkedin: person.linkedin } : {}), ...(person.email ? { email: person.email } : {}) };
}

const available = (tables: Tables, person: ApolloCandidate) =>
  !isSuppressed(tables, profiles(person)) && !/\b(high school|minor|under.?18|teenager)\b/i.test(person.title + " " + person.company);

export function enrichment(store: Ledger, tables: Tables, productId: string, simulated: boolean, now: () => number) {
  const searches = store.collection(productId, "search", S.Struct({ at: amount, row: candidate, fingerprint: id }));
  const matches = store.collection(productId, "match", S.Struct({ at: amount, row: candidate }));
  const credits = store.collection(productId, "credit", S.Struct({ at: amount, id, fingerprint:S.optionalKey(id), status: S.Literals(["reserved","matched","charged","released"]), reviewer: label, evidenceHash:S.optionalKey(id) }));
  const getProduct = () => {
    const product = tables.products.get(productId);
    requireThat(!product.paused && !tables.control.find("lockdown")?.locked, "Paused product");
    return product;
  };
  async function request<T>(run: (service?: { origin: string }) => Promise<T>): Promise<T> {
    if (!simulated) return run();
    if (process.env.APOLLO_BASE_URL) return run({origin:process.env.APOLLO_BASE_URL});
    const local = await startApolloEmulator();
    try { return await run(local); } finally { await local.close(); }
  }
  return {
    async search(query: unknown) {
      getProduct();
      const results = await request(service => apolloSearch(query, service));
      return store.transaction(() => {
        getProduct();
        const at = now();
        return results.filter(row => available(tables, row)).map(row => {
          const key = fingerprint({ productId, row, at });
          return searches.put(row.id, { at, row, fingerprint: key }, at, "Apollo search");
        });
      });
    },
    async enrich(input: unknown) {
      const choice = parse(selected, input);
      const at = now();
      const reservation = store.transaction(() => {
        const { limits, paused } = getProduct();
        const prior = searches.get(choice.id);
        requireThat(freshObservation(prior.at, at, day) && prior.fingerprint === choice.fingerprint, "Select a fresh exact search result");
        requireThat(available(tables, prior.row), "Suppressed or restricted profile");
        const cached = matches.find(choice.id);
        if (cached && freshObservation(cached.at, at, 30 * day)) {
          requireThat(available(tables, cached.row), "Suppressed cache entry");
          return { cached: cached.row };
        }
        const history = credits.list().filter(row => row.status !== "released");
        requireThat(!credits.find(choice.fingerprint), "Selection already used. Refresh the search to match again");
        requireThat(!history.some(item => item.id === choice.id && item.status === "reserved"), "Unresolved enrichment charge");
        const date = new Date(at).toISOString();
        const count = (length: number) => history.filter(item => item.status === "reserved" ||
          new Date(item.at).toISOString().startsWith(date.slice(0,length))).length;
        requireThat(matchAllowed(true, !!choice.reviewer, count(10), limits.apolloDaily ?? 0, count(7), limits.apolloMonthly ?? 0,
          limits.armed, paused, !available(tables, prior.row), !choice.adultConfirmed), "Apollo credit limit or billing refused");
        const entry = credits.put(choice.fingerprint, { at, id: choice.id, fingerprint: choice.fingerprint, status: "reserved", reviewer: choice.reviewer }, at, "one credit reserved");
        return { entry };
      });
      if (reservation.cached) return { cached: true, person: reservation.cached };
      const row = await request(service => apolloEnrich(choice.id, service));
      return store.transaction(() => {
        getProduct();
        requireThat(row.id === choice.id && available(tables, row), "Suppressed or mismatched match");
        const reserved = credits.get(choice.fingerprint);
        requireThat(reserved.status === "reserved", "Reservation already reconciled");
        const finished = now();
        linkAliases(tables, profiles(row), finished);
        credits.put(choice.fingerprint, { ...reservation.entry, status: "matched" }, finished, "one match counted");
        matches.put(choice.id, { row, at:finished }, finished, "verified match response");
        return { cached: false, person: row };
      });
    },
    reconcile(input: unknown) {
      const choice = parse(S.Struct({ fingerprint:id, charged:S.Boolean, evidence:text, reviewer:label }), input);
      return store.transaction(() => {
        const at = now();
        const old = credits.get(choice.fingerprint);
        requireThat(old.status === "reserved" && at >= old.at + 600000, "Wait for the outstanding request before reconciling");
        return credits.put(choice.fingerprint, { ...old, reviewer:choice.reviewer, status:choice.charged ? "charged" : "released",
          evidenceHash:fingerprint(choice.evidence) }, at, "credit reconciliation");
      });
    },
    purge(at: number) {
      for (const { row, at:seen } of searches.list()) if (!freshObservation(seen, at, day) || !available(tables, row)) searches.erase(row.id, at);
      for (const { row, at:seen } of matches.list()) {
        if (!freshObservation(seen, at, 30 * day) || !available(tables, row)) {
          matches.erase(row.id, at);
          if (searches.find(row.id)) searches.erase(row.id, at);
        }
      }
    },
    usage: () => credits.list().map(row => ({ at: row.at, id:row.id, status: row.status, ...(row.status === "reserved" ? { fingerprint:row.fingerprint, reconcileAfter:row.at + 600000 } : {}) })),
    contact(id: string) {
      getProduct();
      const entry = matches.get(id);
      requireThat(freshObservation(entry.at, now(), 30 * day), "Expired match");
      requireThat(entry.row.verified && entry.row.email && available(tables, entry.row), "No verified business route");
      return { name: entry.row.name, company: entry.row.company, title: entry.row.title, profiles: profiles(entry.row),
        sources: ["https://app.apollo.io/#/people/" + id], basis: "research", verifiedOn: new Date(entry.at).toISOString().slice(0,10) };
    },
  };
}
