// Fails if a hard-coded product name has crept back into src (white-label rule).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const FORBIDDEN = /jstack/i;
const ROOT = fileURLToPath(new URL("../src", import.meta.url));

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

const hits = [];
for (const file of walk(ROOT)) {
  readFileSync(file, "utf8")
    .split(/\r?\n/)
    .forEach((line, i) => {
      if (FORBIDDEN.test(line)) hits.push(`${file}:${i + 1}: ${line.trim()}`);
    });
}

if (hits.length) {
  console.error("Hard-coded brand string found. Use useBrand() instead:\n" + hits.join("\n"));
  process.exit(1);
}
console.log("check:brand ok");
