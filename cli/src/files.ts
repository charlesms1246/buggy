import { readdirSync } from "node:fs";
import { join } from "node:path";

export function solidityFiles(dir: string, skip: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skip.has(entry.name)) out.push(...solidityFiles(path, skip));
    } else if (entry.isFile() && entry.name.endsWith(".sol")) {
      out.push(path);
    }
  }
  return out.sort();
}
