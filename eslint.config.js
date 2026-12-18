import js from "@eslint/js";
import react from "@eslint-react/eslint-plugin";
import tailwind from "eslint-plugin-better-tailwindcss";
import boundaries from "eslint-plugin-boundaries";
import reactHooks from "eslint-plugin-react-hooks";
import refresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import vibelang from "vibelang/eslint";
import { vibestackConfig } from "vibestack/eslint";

const config = vibestackConfig({
  root: import.meta.dirname,
  design: "packages/design-system",
  plugins: { js, tseslint, vibelang, react, reactHooks, refresh, boundaries, tailwind },
});

const project = config.find(entry => entry.settings?.["boundaries/elements"]);
const [severity, dependencies] = project.rules["boundaries/dependencies"];
export default [
  ...config,
  { ignores: ["packages/emulators/.shared/**"] },
  {
    files: ["packages/engine/fixtures/forms/*.js"],
    languageOptions: { globals: { URLSearchParams: "readonly", document: "readonly", fetch: "readonly", location: "readonly" } },
  },
  {
    files: ["packages/emulators/**/*.mjs"],
    languageOptions: {
      globals: {
        AbortSignal: "readonly", Buffer: "readonly", TextDecoder: "readonly", URL: "readonly",
        URLSearchParams: "readonly", crypto: "readonly", fetch: "readonly", process: "readonly",
      },
    },
  },
  {
    files: ["packages/engine/**/*.{ts,vibe}", "packages/emulators/**/*.mjs"],
    settings: {
      "boundaries/elements": [
        { type: "gtm-emulators", pattern: ["packages/emulators/openings"] },
        ...project.settings["boundaries/elements"],
        { type: "shared-qa", pattern: ["packages/emulators/.shared/qa", "packages/emulators/.shared/src"] },
        { type: "gtm-emulators", pattern: ["packages/emulators/.shared/emulators/gtm", "packages/emulators/.shared/emulators/data"] },
      ],
    },
    rules: {
      "boundaries/dependencies": [severity, {
        ...dependencies,
        policies: [
          ...dependencies.policies,
          {
            from: { element: { type: "package", captured: { name: "emulators" } } },
            allow: [
              { to: { element: { type: "package", captured: { name: "engine" } } } },
              { to: { element: { type: "gtm-emulators" } } },
              { to: { element: { type: "shared-qa" } } },
            ],
          },
          {
            from: { element: { type: "package", captured: { name: "engine" } } },
            allow: { to: { element: { type: "gtm-emulators" } } },
          },
        ],
      }],
    },
  },
];
