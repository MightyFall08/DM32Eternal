// Bundles the app into one self-contained HTML file: dist/DM32Eternal-Studio.html
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const out = await build({
	entryPoints: ["src/main.js"], bundle: true, format: "iife", minify: true, write: false, target: "chrome110",
	legalComments: "none", loader: { ".json": "json" },
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const css = readFileSync("src/style.css", "utf8");
const notice = `DM32Eternal Studio. Includes code from RadioFoundry and DM32-nxdn-p25 (lyra XE1POC), used under the MIT License:\n\n${readFileSync("LICENSE", "utf8").replace(/--/g, "- -")}\n${readFileSync("NOTICE", "utf8").replace(/--/g, "- -")}`;
const icon = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#6ea8ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="24" height="24" rx="6" fill="#111317" stroke="none"/><path d="M9 4h4M11 4v3M8 7h8a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 16 20H8a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 8 7zM9.5 11h5M9.5 14.5h5"/></svg>`);
const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>DM32Eternal Studio</title><link rel="icon" href="${icon}">
<!-- ${notice} -->
<style>${css}</style></head>
<body><div id="app"></div><script>${js}</script></body></html>`;
mkdirSync("dist", { recursive: true });
writeFileSync("dist/DM32Eternal-Studio.html", html);
console.log("dist/DM32Eternal-Studio.html", (html.length / 1024).toFixed(0), "KB");
