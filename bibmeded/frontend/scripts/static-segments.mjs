import { copyFileSync, existsSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";

// Next 16.5 builds segment names from OS-relative paths but only converts
// forward slashes to dots. On Windows the static router then requests
// __next.import.__PAGE__.txt while the export contains __next.import/__PAGE__.txt.
// Keep the original and supply the missing filename for client navigation.
if (process.platform === "win32" && process.env.NEXT_PUBLIC_PAGES_DEMO_PATH) {
  for (const file of readdirSync("out", { recursive: true })) {
    if (!file.endsWith(".txt")) continue;
    const parts = file.split(sep);
    const start = parts.findIndex(part => part.startsWith("__next."));
    if (start < 0 || start === parts.length - 1) continue;
    const alias = join("out", ...parts.slice(0, start), parts.slice(start).join("."));
    if (!existsSync(alias)) copyFileSync(join("out", file), alias);
  }
}
