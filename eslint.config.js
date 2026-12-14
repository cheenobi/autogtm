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
  commented: {
    "packages/ui/.storybook/preview.ts": 1, "packages/ui/src/components/Button.meta.tsx": 4, "packages/ui/src/components/Button.tsx": 1,
    "packages/ui/src/components/Card.meta.tsx": 1, "packages/ui/src/components/Dialog.meta.tsx": 2, "packages/ui/src/components/Progress.tsx": 1,
    "packages/ui/src/lib/cn.ts": 2, "packages/ui/vite.config.ts": 1, "packages/ui/vitest.config.ts": 1,
  },
});

const project = config.find(entry => entry.settings?.["boundaries/elements"]);
const [severity, dependencies] = project.rules["boundaries/dependencies"];
export default [
  ...config,
  {
    files: ["packages/engine/**/*.ts"],
    settings: {
      "boundaries/elements": [
        ...project.settings["boundaries/elements"],
        { type: "gtm-emulators", pattern: "emulators/.shared/emulators/gtm" },
      ],
    },
    rules: {
      "boundaries/dependencies": [severity, {
        ...dependencies,
        policies: [
          ...dependencies.policies,
          {
            from: { element: { type: "package", captured: { name: "engine" } } },
            allow: { to: { element: { type: "gtm-emulators" } } },
          },
        ],
      }],
    },
  },
];
