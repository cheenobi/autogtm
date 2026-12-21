// spec/app/index.md, "Story: Browse the workspace"
declare module "virtual:workspace" {
  export interface Page { title: string; name: string; styles: string; id: string; body: string }
  export interface Workspace { overview: Page; products: Record<string, Page> }
  const workspace: Workspace;
  export default workspace;
}

declare module "virtual:console-mode" {
  export const consoleEnabled: boolean;
  export interface ConsoleModeConfig { enabled: boolean }
  const consoleMode: ConsoleModeConfig;
  export default consoleMode;
}
