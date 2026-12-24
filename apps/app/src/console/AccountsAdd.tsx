import { Input } from "@autogtm/design-system";
import { type FormEvent, useRef, useState } from "react";
import { loginPlatform, platformName, PLATFORMS } from "./accounts.ts";
import { type Desk } from "./desk.ts";
import { Button } from "./ui.tsx";

const FIELD = "block min-h-10 w-full rounded-md border border-input bg-background px-3 text-foreground";
const VAULT = "GTM Vault / ";

function TextField({ name, label, before }: { name: string; label: string; before?: string }) {
  return (
    <label className="block space-y-2">
      <span className="block">{label}</span>
      <span className="flex items-center gap-3">
        {before ? <span className="shrink-0 text-muted-foreground">{before}</span> : null}
        <Input aria-label={label} name={name} required autoCorrect="off" autoCapitalize="none" spellCheck={false} className={`${FIELD} min-w-0`} />
      </span>
    </label>
  );
}

export function AccountsAdd({ desk, platform }: { desk: Desk; platform?: string }) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { client, detail, unsaved } = desk;
  const start = loginPlatform(platform ?? "gmail");
  const platforms = PLATFORMS.includes(start) ? PLATFORMS : [start, ...PLATFORMS];
  const leave = () => unsaved.leave(() => dialogRef.current?.close());

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    const handleOrEmail = read("handleOrEmail");
    const chromeProfile = read("chromeProfile");
    const item = read("item");
    if (!handleOrEmail || !chromeProfile || !item) {
      setProblem("Fill in every field.");
      return;
    }
    setProblem("");
    const saved = await desk.run("account-save", async () => {
      if (!client.upsertAccount) throw new Error("Accounts cannot be changed here.");
      try {
        return await client.upsertAccount({
          projectId: detail.productId,
          platform: read("platform"),
          label: `${platformName(read("platform"))} ${handleOrEmail}`,
          handleOrEmail,
          chromeProfile,
          owner: read("owner") === "shaw" ? "shaw" : "nubs",
          loginStatus: "needs_login",
          vaultRef: `1Password · ${VAULT}${item}`,
          notes: null,
        });
      } catch (cause) {
        setProblem(cause instanceof Error ? cause.message : "The account was not saved.");
        return null;
      }
    });
    if (!saved) return;
    unsaved.clear();
    dialogRef.current?.close();
    desk.setRoster(saved.accounts);
    desk.say({ tone: "ok", text: "Saved" });
  };

  return (
    <>
      <Button onClick={() => {
        setProblem("");
        setOpen(true);
        dialogRef.current?.showModal();
      }}>Add account{platform ? <span className="sr-only"> for {platformName(platform)}</span> : null}</Button>
      <dialog
        ref={dialogRef}
        aria-label="Add account"
        onCancel={(event) => {
          event.preventDefault();
          leave();
        }}
        onClose={() => {
          unsaved.clear();
          setOpen(false);
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-panel border border-border bg-popover p-6 text-popover-foreground shadow-lg backdrop:bg-background/80"
      >
        {open ? (
          <form onInput={unsaved.mark} onSubmit={(event) => void save(event)} className="space-y-5 text-sm">
            <h2 className="text-lg font-semibold">Add account</h2>
            <label className="block space-y-2">
              <span className="block">Platform</span>
              <select name="platform" defaultValue={start} className={FIELD}>
                {platforms.map((id) => <option key={id} value={id}>{platformName(id)}</option>)}
              </select>
            </label>
            <TextField name="handleOrEmail" label="Handle or email" />
            <TextField name="chromeProfile" label="Chrome profile" />
            <TextField name="item" label="1Password item" before={VAULT.trim()} />
            <label className="block space-y-2">
              <span className="block">Owner</span>
              <select name="owner" defaultValue="nubs" className={FIELD}>
                <option value="nubs">Nubs</option>
                <option value="shaw">Shaw</option>
              </select>
            </label>
            {problem ? <p role="alert" className="text-destructive wrap-anywhere">{problem}</p> : null}
            <div className="flex justify-end gap-2">
              <Button kind="quiet" onClick={leave}>Cancel</Button>
              <Button kind="primary" type="submit" disabled={desk.busy !== null}>Save account</Button>
            </div>
          </form>
        ) : null}
      </dialog>
    </>
  );
}
