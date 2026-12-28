import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const websiteDir = path.resolve(__dirname, "..");
const distDir = path.join(websiteDir, "dist");
const ssrDir = path.join(websiteDir, "dist-ssr");

const rootPkg = JSON.parse(
  fs.readFileSync(path.resolve(websiteDir, "../package.json"), "utf8"),
);

const entryPath = path.join(ssrDir, "entry-server.js");
const { render } = await import(pathToFileURL(entryPath).href);
const appHtml = render();

const indexPath = path.join(distDir, "index.html");
let html = fs.readFileSync(indexPath, "utf8");
html = html.replace("<!--app-html-->", appHtml);
html = html.replaceAll("__APP_VERSION__", String(rootPkg.version));
fs.writeFileSync(indexPath, html, "utf8");

fs.rmSync(ssrDir, { recursive: true, force: true });
console.log(`Prerendered dist/index.html (version ${rootPkg.version}, ${appHtml.length} chars)`);
