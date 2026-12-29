// Sets the version everywhere it is written: node scripts/version.mjs 0.4.0
import { readFileSync, writeFileSync } from "node:fs";

const next = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(next ?? "")) {
  console.error("Say which version, like 0.4.0");
  process.exit(1);
}
const root = new URL("../", import.meta.url);
const edit = (file, find) => {
  const path = new URL(file, root);
  const before = readFileSync(path, "utf8");
  if (before.search(find) < 0) throw new Error(`No version found in ${file}`);
  writeFileSync(path, before.replace(find, (_, start) => start + next));
};
edit("package.json", /("version": ")[^"]+/);
edit("package-lock.json", /("name": "command-centre",\s+"version": ")[^"]+/g);
edit("src-tauri/tauri.conf.json", /("version": ")[^"]+/);
edit("src-tauri/Cargo.toml", /(^version = ")[^"]+/m);
edit("src-tauri/Cargo.lock", /(name = "command-centre"\nversion = ")[^"]+/);
console.log(`Now version ${next}. Add what changed to CHANGELOG.md.`);
