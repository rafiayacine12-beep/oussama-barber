// Usage: cd intro3d && npm i && npm run build   ->  ../intro3d.js (bundle iife, lazy-loaded by index.html)
import { build } from "esbuild";
await build({ entryPoints: ["src/main.js"], bundle: true, minify: true, format: "iife", target: ["es2019"], outfile: "../intro3d.js", legalComments: "none" });
console.log("ok");
