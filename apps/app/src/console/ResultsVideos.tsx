import { formatBytes, formatTimestamp } from "./format.ts";
import { type AssetGate, type CreativeAsset } from "./types.ts";
import { Details, Section, Status } from "./ui.tsx";

const LARGEST_POST = 16 * 1024 * 1024;
const GATES: Readonly<Record<AssetGate["stage"], string>> = {
  VideoScript: "Script",
  VideoVoiceRender: "Voice",
  VideoQa: "Quality check",
};

function Gates({ gates }: { gates: readonly AssetGate[] }) {
  return (
    <ol aria-label="Checks" className="flex">
      {gates.map((gate, index) => (
        <li key={gate.stage} className="relative flex-1 space-y-2 text-sm">
          {index > 0 ? <span aria-hidden="true" className={`absolute top-3 right-full mr-1 left-[calc(-100%+1.75rem)] h-0.5 ${gate.passed ? "bg-ok" : "bg-border"}`} /> : null}
          <svg aria-hidden="true" viewBox="0 0 24 24" className={`size-6 ${gate.passed ? "fill-ok" : "fill-card stroke-input"}`}>
            <circle cx="12" cy="12" r="10" strokeWidth="2" />
            {gate.passed ? <path d="m7.5 12.5 3 3 6-6.5" className="fill-none stroke-card stroke-2" strokeLinecap="round" strokeLinejoin="round" /> : null}
          </svg>
          <p className={gate.passed ? "" : "text-muted-foreground"}>
            {GATES[gate.stage]}<span className="sr-only">{gate.passed ? " passed" : " not passed"}</span>
          </p>
        </li>
      ))}
    </ol>
  );
}

function Media({ asset }: { asset: CreativeAsset }) {
  const name = asset.description || asset.id;
  if (!asset.streamAvailable) {
    return (
      <div className="flex aspect-video items-center justify-center rounded-lg bg-secondary p-4 text-sm">
        <Status tone="warn">File not found on this Mac</Status>
      </div>
    );
  }
  if (asset.format.startsWith("image/")) return <img src={asset.streamUrl} alt={name} className="aspect-video w-full rounded-lg bg-secondary object-contain" />;
  return (
    <video
      controls
      playsInline
      preload="metadata"
      src={asset.streamUrl}
      aria-label={`Play ${name}`}
      className="aspect-video w-full rounded-lg bg-secondary object-contain"
    >
      <track kind="captions" label="Captions" />
    </video>
  );
}

export function ResultsVideos({ assets }: { assets: readonly CreativeAsset[] }) {
  return (
    <Section title={assets.every(({ format }) => format.startsWith("video/")) ? "Videos without a post" : "Media without a post"}>
      <ul className="grid gap-12 md:grid-cols-2">
        {assets.map((asset) => (
          <li key={asset.id} className="min-w-0 space-y-5">
            <Media asset={asset} />
            <p className="font-medium wrap-anywhere">{asset.description || asset.id}</p>
            {asset.fileBytes !== null && asset.fileBytes > LARGEST_POST ? <p className="text-sm"><Status tone="warn">Over 16 MB, too large to post</Status></p> : null}
            <Gates gates={asset.gates} />
            <Details label="Evidence">
              <ul className="space-y-3 text-sm">
                {asset.gates.map((gate) => (
                  <li key={gate.stage}>
                    <span className="font-medium">{GATES[gate.stage]}</span>
                    <span className="block text-muted-foreground wrap-anywhere">
                      {gate.evidence ?? "No evidence recorded"}{gate.at ? `, ${formatTimestamp(gate.at)}` : ""}
                    </span>
                  </li>
                ))}
                <li className="text-xs text-muted-foreground wrap-anywhere">
                  {asset.id}, {asset.format}, {formatBytes(asset.fileBytes)}<br />{asset.digest}
                </li>
              </ul>
            </Details>
          </li>
        ))}
      </ul>
    </Section>
  );
}
