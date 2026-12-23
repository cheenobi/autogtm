import { formatBytes, formatTimestamp, shortDigest } from "./format.ts";
import { type CreativeAsset } from "./types.ts";

const MAX_SOCIAL_PUBLISH_BYTES = 16 * 1024 * 1024;

export interface VideoScreeningPanelProps {
  assets: CreativeAsset[];
  highlightedAssetId: string | null;
  onSelectDraft: (draftId: string) => void;
}

export function VideoScreeningPanel({
  assets,
  highlightedAssetId,
  onSelectDraft,
}: VideoScreeningPanelProps) {
  if (assets.length === 0) {
    return (
      <section aria-label="Video screening panel" className="rounded-panel border border-border bg-card p-8 text-center shadow-sm">
        <h2 className="text-base font-semibold text-foreground">No registered video or creative assets</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Register Cold Open or EffectCraft MP4 cuts with AutoGTM to screen them inline and inspect all three asset-review gates.
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Video screening panel" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-foreground">Video Screening Room</h2>
          <p className="text-xs text-muted-foreground">
            Streams strictly from ledger-registered assets verified against SHA-256 digests on local disk.
          </p>
        </div>
        <span className="rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground">
          {assets.length} registered {assets.length === 1 ? "asset" : "assets"}
        </span>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {assets.map((asset) => {
          const isHighlighted = highlightedAssetId === asset.id;
          const underSocialCap = asset.fileBytes !== null && asset.fileBytes <= MAX_SOCIAL_PUBLISH_BYTES;
          return (
            <article
              key={asset.id}
              className={
                isHighlighted
                  ? "rounded-panel border-2 border-primary bg-card p-5 shadow-md"
                  : "rounded-panel border border-border bg-card p-5 shadow-sm"
              }
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-mono text-base font-semibold text-foreground">{asset.id}</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">{asset.description}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-ok/30 bg-ok-wash px-2.5 py-0.5 text-xs font-medium text-ok">
                    {asset.stage}
                  </span>
                  {asset.fileBytes !== null ? (
                    <span
                      className={
                        underSocialCap
                          ? "rounded-full border border-ok/30 bg-ok-wash px-2 py-0.5 font-mono text-xs text-ok"
                          : "rounded-full border border-destructive/30 bg-destructive-wash px-2 py-0.5 font-mono text-xs text-destructive"
                      }
                    >
                      {formatBytes(asset.fileBytes)} {underSocialCap ? "<= 16 MiB" : "> 16 MiB"}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="mt-4 overflow-hidden rounded-lg border border-border bg-background">
                {!asset.streamAvailable ? (
                  <div className="flex h-48 items-center justify-center p-4 text-center text-xs text-muted-foreground">
                    Local file matching SHA-256 digest {shortDigest(asset.digest)} was not found in the ledger media directory.
                  </div>
                ) : asset.format.startsWith("video/") ? (
                  <video
                    controls
                    playsInline
                    preload="metadata"
                    src={asset.streamUrl}
                    aria-label={`Screening playback for ${asset.id}`}
                    className="mx-auto max-h-96 w-full bg-background object-contain"
                  >
                    <track kind="captions" label="No external captions file" />
                  </video>
                ) : (
                  <img src={asset.streamUrl} alt={asset.description} className="mx-auto max-h-96 object-contain" />
                )}
              </div>

              <div className="mt-4">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Asset-Review Gates (3 Required Stages)
                </div>
                <ol className="mt-2 grid gap-2 sm:grid-cols-3">
                  {asset.gates.map((gate) => (
                    <li
                      key={gate.stage}
                      className={
                        gate.passed
                          ? "rounded-lg border border-ok/30 bg-ok-wash p-3"
                          : "rounded-lg border border-border bg-muted p-3"
                      }
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-foreground">{gate.label}</span>
                        <span className={gate.passed ? "text-xs font-semibold text-ok" : "text-xs font-medium text-muted-foreground"}>
                          {gate.passed ? "PASS" : "PENDING"}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">{formatTimestamp(gate.at)}</div>
                      {gate.evidence ? (
                        <p className="mt-1.5 text-xs leading-snug text-foreground">{gate.evidence}</p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
                <span className="font-mono text-muted-foreground" title={asset.digest}>
                  SHA-256: {shortDigest(asset.digest)} · {asset.format}
                </span>
                {asset.linkedDraftIds.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-muted-foreground">Drafts:</span>
                    {asset.linkedDraftIds.map((draftId) => (
                      <button
                        key={draftId}
                        type="button"
                        onClick={() => onSelectDraft(draftId)}
                        className="rounded border border-input bg-background px-2 py-0.5 font-mono text-xs font-medium text-foreground hover:bg-accent"
                      >
                        {draftId}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
