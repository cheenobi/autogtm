import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import vibelang from "vibelang-vite";
import { vibestackVite } from "vibestack/vite";
import { defineConfig } from "vite";
import { workspace } from "./workspace.ts";

export default defineConfig({ plugins: [workspace, vibelang(), react(), tailwindcss(), ...vibestackVite()] });
