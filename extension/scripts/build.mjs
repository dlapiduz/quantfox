// Compiles src/ into dist/ and copies static/ beside it. Load dist/ unpacked.
import { execFileSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
rmSync(`${root}dist`, { recursive: true, force: true });
execFileSync(`${root}node_modules/.bin/tsc`, ["-p", `${root}tsconfig.build.json`], { stdio: "inherit" });
cpSync(`${root}static`, `${root}dist`, { recursive: true });
console.log("built extension/dist");
