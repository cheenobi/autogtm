// spec/app/index.md, "The app shows the overview or one of a product's pages"
import { always } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";
export * from "@antithesishq/bombadil/browser/defaults";

const onePage = extract(({ document }) => document.querySelectorAll("main").length <= 1);

const storedIsView = extract(({ window }) => {
  const stored = JSON.parse(window.localStorage.getItem("view") ?? '{"open":""}') as { open?: unknown };
  return typeof stored.open === "string";
});

export const oneWorkspacePage = always(() => onePage.current);

export const storedViewIsAPage = always(() => storedIsView.current);
