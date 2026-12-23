import { type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";

export function HqInput(props: InputHTMLAttributes<HTMLInputElement>) {
  // eslint-disable-next-line no-restricted-syntax -- workspace exposes tokens only in @autogtm/design-system without a React UI package
  return <input {...props} />;
}

export function HqTextarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  // eslint-disable-next-line no-restricted-syntax -- workspace exposes tokens only in @autogtm/design-system without a React UI package
  return <textarea {...props} />;
}
