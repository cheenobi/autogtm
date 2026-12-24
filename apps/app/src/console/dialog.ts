import { type MouseEvent } from "react";

export const dismissable = {
  closedby: "any" as const,
  onMouseDown: ({ currentTarget, detail }: MouseEvent<HTMLDialogElement>) =>
    currentTarget.setAttribute("closedby", detail > 1 ? "closerequest" : "any"),
};
