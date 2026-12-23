// spec/engine/index.md, "Story: Publish social posts"
import type { PartProps } from "./Project.tsx";
import { type PostText, readPost } from "./post.ts";
import { toInbox } from "./route.ts";
import { button, CopyButton, Dot, Empty, Hold, Panel, quiet, type Tone } from "./ui.tsx";
import type { Asset, Draft } from "./view.ts";

const places: Record<Draft["state"], readonly [string, Tone, "approve" | "click" | "sent"]> = {
  "to-approve": ["To approve", "warn", "approve"], held: ["Held", "bad", "approve"], "ready-to-click": ["Ready to post by hand", "ok", "click"],
  sent: ["Posted", "quiet", "sent"],
};

export function PostBody({ text }: { text: PostText }) {
  return (
    <>
      <p className="whitespace-pre-wrap wrap-anywhere">{text.post}</p>
      {text.firstReply ? <div className="mt-3 border-l-2 border-border pl-3"><p className={quiet}>First reply</p><p className="whitespace-pre-wrap wrap-anywhere">{text.firstReply}</p></div> : null}
      {text.internal.length ? (
        <div className="mt-4 rounded-md border border-border bg-background p-3" role="note" aria-label="Not part of the post">
          <p className="text-xs font-medium">Not part of the post</p>
          {text.internal.map(line => <p key={line} className="text-xs wrap-anywhere text-muted-foreground">{line}</p>)}
        </div>
      ) : null}
    </>
  );
}

const megabytes = (bytes: number) => (bytes / 1_048_576).toFixed(1) + " MB";

export function Video({ asset }: { asset: Asset }) {
  return (
    <article aria-label={asset.description || asset.id} className="min-w-0 rounded-lg border border-border bg-card p-4">
      {!asset.streamAvailable ? <p className="rounded-md bg-background px-3 py-8 text-center text-muted-foreground">The file is not on this computer.</p>
        : asset.format.startsWith("video/") ? (
          <video controls playsInline preload="metadata" src={asset.streamUrl} aria-label={"Play " + (asset.description || asset.id)}
            className="max-h-96 w-full rounded-md bg-background object-contain"><track kind="captions" label="No captions file" /></video>
        ) : <img src={asset.streamUrl} alt={asset.description || asset.id} className="mx-auto max-h-96 rounded-md object-contain" />}
      <h3 className="mt-3 font-medium wrap-anywhere">{asset.description || asset.id}</h3>
      <p className={quiet}>{asset.format}{asset.fileBytes === null ? "" : " · " + megabytes(asset.fileBytes)}</p>
      <ul className="mt-2 space-y-1 text-xs">
        {asset.gates.map(gate => (
          <li key={gate.stage} className="flex items-start gap-1.5"><span className="mt-1 flex"><Dot tone={gate.passed ? "ok" : "warn"} /></span>
            <span>{gate.stage.replace(/^Video/u, "").replace(/^Qa$/u, "Quality check")}: {gate.passed ? "passed" : "not yet"}{gate.evidence ? ". " + gate.evidence : ""}</span></li>
        ))}
      </ul>
    </article>
  );
}

export function Posts({ state, project, view }: PartProps) {
  const posts = view.drafts.filter(row => row.contactId === null);
  const assets = state.desks[project]?.assets ?? [];
  const media = new Map(assets.map(row => [row.id, row]));
  const linked = new Set(posts.map(row => row.asset));
  const loose = assets.filter(row => !linked.has(row.id));
  return (
    <>
      <Panel title="Posts" note="Read, approve, then post by hand from your own account.">
        {posts.length ? (
          <ul className="divide-y divide-border border-y border-border">
            {posts.map(row => {
              const [label, tone, tab] = places[row.state];
              const text = readPost(row.body);
              const asset = row.asset ? media.get(row.asset) : undefined;
              return (
                <li key={row.actionId}>
                  <article aria-label={(row.subject ?? row.channel) + " post"} className="grid gap-4 px-4 py-4 lg:grid-cols-12 lg:px-6"
                    data-story='spec/engine/index.md, "Story: Publish social posts"' data-quint="publishable">
                    <div className="min-w-0 lg:col-span-7">
                      <p className="mb-2 flex flex-wrap items-center gap-1.5 text-xs"><Dot tone={tone} />{label} · {row.channel} · {row.from ?? "No account chosen"}</p>
                      {row.subject ? <h3 className="mb-1 font-semibold">{row.subject}</h3> : null}
                      <PostBody text={text} />
                      {row.state === "held" ? <div className="mt-2"><Hold reason={row.reason} /></div> : null}
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <a className={button} href={toInbox(project, tab, row.actionId)}>{row.state === "to-approve" ? "Read and approve" : "Open"}</a>
                        <CopyButton value={text.post} label="Copy post" />
                        {text.firstReply ? <CopyButton value={text.firstReply} label="Copy first reply" /> : null}
                      </div>
                    </div>
                    {asset ? <div className="min-w-0 lg:col-span-5"><Video asset={asset} /></div> : null}
                  </article>
                </li>
              );
            })}
          </ul>
        ) : <Empty title="No posts yet"><p>Drafted posts and comments appear here.</p></Empty>}
      </Panel>
      {loose.length ? <Panel title="Videos and images" note="Not linked to a post yet."><div className="grid gap-4 px-4 pb-4 lg:grid-cols-2 lg:px-6">{loose.map(row => <Video key={row.id} asset={row} />)}</div></Panel> : null}
    </>
  );
}
