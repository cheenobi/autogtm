import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import vibelang from "vibelang-vite";
import { vibestackVite } from "vibestack/vite";
import { defineConfig } from "vite";
import { consolePlugin } from "./server/console-plugin.ts";
import { workspace } from "./workspace.ts";

export default defineConfig({ plugins: [consolePlugin(), workspace, vibelang(), react(), tailwindcss(), ...vibestackVite()] });
