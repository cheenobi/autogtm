import { Input } from "@autogtm/design-system";
import { type FormEvent, useRef, useState } from "react";
import { platformName, PLATFORMS } from "./accounts.ts";
import { type Desk } from "./desk.ts";
import { type AccountRosterStatus } from "./types.ts";
import { Button } from "./ui.tsx";

const FIELD = "block min-h-10 w-full rounded-md border border-input bg-background px-3 text-foreground";
const TEXT_FIELDS = [
  { name: "label", label: "Account Label", placeholder: "Official X", required: true, initial: "" },
  { name: "handleOrEmail", label: "Handle or Email", placeholder: "@handle or ops@example.com", required: true, initial: "" },
  { name: "chromeProfile", label: "Chrome Profile", placeholder: "Project, purpose", required: true, initial: "" },
  { name: "vaultRef", label: "1Password Reference", placeholder: "Vault / Item, never the password", required: true, initial: "1Password · GTM Vault / " },
  { name: "notes", label: "Notes", placeholder: "Optional", required: false, initial: "" },
] as const;

export function AccountsAdd({ desk }: { desk: Desk }) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { client, detail } = desk;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    const status = read("loginStatus");
    const loginStatus: AccountRosterStatus = status === "ready" || status === "warm" ? status : "needs_login";
    const input = {
      projectId: detail.productId,
      platform: read("platform"),
      label: read("label"),
      handleOrEmail: read("handleOrEmail"),
      chromeProfile: read("chromeProfile"),
      owner: read("owner") === "shaw" ? "shaw" as const : "nubs" as const,
      loginStatus,
      vaultRef: read("vaultRef"),
      notes: read("notes") || null,
    };
    if (!input.label || !input.handleOrEmail || !input.chromeProfile || !input.vaultRef) {
      setProblem("Fill in every field except notes.");
      return;
    }
    setProblem("");
    const saved = await desk.run("account-save", async () => {
      if (!client.upsertAccount) throw new Error("Accounts cannot be changed here.");
      try {
        return await client.upsertAccount(input);
      } catch (cause) {
        setProblem(cause instanceof Error ? cause.message : "The account was not saved.");
        return null;
      }
    });
    if (!saved) return;
    desk.setRoster(saved.accounts);
    dialogRef.current?.close();
    desk.say({ tone: "ok", text: "Saved" });
  };

  return (
    <>
      <Button onClick={() => {
        setProblem("");
        setOpen(true);
        dialogRef.current?.showModal();
      }}>Add account</Button>
      <dialog
        ref={dialogRef}
        aria-label="Add account"
        onClose={() => setOpen(false)}
        className="m-auto w-full max-w-lg rounded-panel border border-border bg-popover p-6 text-popover-foreground shadow-lg backdrop:bg-background/80"
      >
        {open ? (
          <form onSubmit={(event) => void save(event)} className="space-y-5 text-sm">
            <h2 className="text-lg font-semibold">Add account</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2 sm:col-span-2">
                <span className="block">Platform</span>
                <select name="platform" defaultValue="gmail" className={FIELD}>
                  {PLATFORMS.map((platform) => <option key={platform} value={platform}>{platformName(platform)}</option>)}
                </select>
              </label>
              {TEXT_FIELDS.map((field) => (
                <label key={field.name} className="block space-y-2 sm:col-span-2">
                  <span className="block">{field.label}</span>
                  <Input
                    name={field.name}
                    required={field.required}
                    defaultValue={field.initial}
                    placeholder={field.placeholder}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className={`${FIELD} placeholder:text-muted-foreground`}
                  />
                </label>
              ))}
              <label className="block space-y-2">
                <span className="block">Owner</span>
                <select name="owner" defaultValue="nubs" className={FIELD}>
                  <option value="nubs">Nubs</option>
                  <option value="shaw">Shaw</option>
                </select>
              </label>
              <label className="block space-y-2">
                <span className="block">Status</span>
                <select name="loginStatus" defaultValue="ready" className={FIELD}>
                  <option value="ready">Ready</option>
                  <option value="warm">Warming up</option>
                  <option value="needs_login">Signed out</option>
                </select>
              </label>
            </div>
            {problem ? <p role="alert" className="text-destructive wrap-anywhere">{problem}</p> : null}
            <div className="flex justify-end gap-2">
              <Button kind="quiet" onClick={() => dialogRef.current?.close()}>Cancel</Button>
              <Button kind="primary" type="submit" disabled={desk.busy !== null}>Save account</Button>
            </div>
          </form>
        ) : null}
      </dialog>
    </>
  );
}
