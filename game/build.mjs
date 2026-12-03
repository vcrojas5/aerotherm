// Bundle the game into ONE self-contained HTML file (JS, CSS and the
// IBM Plex Sans Condensed font inlined), so it runs offline, from a
// file, or embedded in the Streamlit website.
//
//   npm run build          -> dist/aerotherm-game.html (minified)
//                             + dist/index.html (stub for the website)
//   npm run build -- --dev -> unminified, with inline source map

import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const dev = process.argv.includes("--dev");
const here = (p) => new URL(p, import.meta.url);

// classboard.js (the class leaderboard link to the website) is
// bundled first, so the Streamlit component handshake happens even
// before the game has loaded, whether or not the screens import it.
const js = await build({
  stdin: {
    contents: 'import "./src/net/classboard.js";\nimport "./src/main.js";\n',
    resolveDir: here("./").pathname,
    sourcefile: "entry.js",
  },
  bundle: true,
  format: "iife",
  target: "es2020",
  minify: !dev,
  sourcemap: dev ? "inline" : false,
  write: false,
  legalComments: "eof",
});

const fontDir = "./node_modules/@fontsource/ibm-plex-sans-condensed/files/";
const fonts = [400, 500, 600, 700].map((w) => {
  const b64 = readFileSync(here(`${fontDir}ibm-plex-sans-condensed-latin-${w}-normal.woff2`)).toString("base64");
  return `@font-face{font-family:"Plex Cond";font-style:normal;font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${b64}) format("woff2");}`;
}).join("\n");

const css = readFileSync(here("./src/styles.css"), "utf8");
const code = js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = readFileSync(here("./src/index.html"), "utf8")
  .replace("/*FONTS*/", () => fonts)
  .replace("/*CSS*/", () => css)
  .replace("/*JS*/", () => code);

mkdirSync(here("./dist/"), { recursive: true });
writeFileSync(here("./dist/aerotherm-game.html"), html);
// The website embeds dist/ as a Streamlit custom component, whose
// frontend always loads <dir>/index.html. This stub opens the game in
// the same frame (keeping ?streamlitUrl=...), so there is still only
// one copy of the 1 MB game. Streamlit hides a component's frame until
// it says "componentReady"; the stub says it first, so the game starts
// in a full-size frame, and the game says it again (Streamlit answers
// every componentReady with a fresh render).
writeFileSync(here("./dist/index.html"), `<!doctype html>
<meta charset="utf-8">
<title>AeroTherm</title>
<script>
try {
  const site = new URLSearchParams(location.search).get("streamlitUrl");
  if (site && parent !== window) parent.postMessage({ isStreamlitMessage: true, type: "streamlit:componentReady", apiVersion: 1 }, new URL(site).origin);
} catch (e) { /* not embedded */ }
location.replace("aerotherm-game.html" + location.search + location.hash);
</script>
<a href="aerotherm-game.html">Open the game</a>
`);
console.log(`dist/aerotherm-game.html  ${(html.length / 1024).toFixed(0)} KB${dev ? " (dev)" : ""}`);
