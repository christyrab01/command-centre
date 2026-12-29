// Used by .github/workflows/release.yml.
//   node scripts/release.mjs notes      what's new in this version
//   node scripts/release.mjs manifest   checks the signed installer and writes latest.json
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (file) => readFileSync(new URL(file, root), "utf8");
export const version = JSON.parse(read("package.json")).version;
const stop = (why) => { console.error(why); process.exit(1); };

/** The lines under this version's heading in CHANGELOG.md. */
export function notes(text = read("CHANGELOG.md"), v = version) {
  const part = text.replace(/\r/g, "").split(/^## /m).find((p) => p.split("\n")[0].trim() === v);
  return part?.split("\n").slice(1).join("\n").trim() ?? "";
}

/** Checks a signature the way the app will, and that it names this version.
 *  If the two halves of the key didn't belong together, every installed copy
 *  would refuse the update, so better to find out here. */
export function checkSignature(file, signature, publicKey, v) {
  const lines = (text) => Buffer.from(text.trim(), "base64").toString("utf8").split("\n");
  const key = Buffer.from(lines(publicKey)[1] ?? "", "base64");
  const [, mark, comment = "", seal = ""] = lines(signature);
  const sig = Buffer.from(mark ?? "", "base64");
  if (key.length !== 42 || sig.length !== 74) return "The key or the signature isn't in the expected form.";
  if (!key.subarray(2, 10).equals(sig.subarray(2, 10))) return "UPDATE_PUBLIC_KEY and TAURI_SIGNING_PRIVATE_KEY don't belong together.";
  const ed = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), key.subarray(10)]), format: "der", type: "spki" });
  const trusted = comment.replace(/^trusted comment: /, "");
  if (!verify(null, createHash("blake2b512").update(file).digest(), ed, sig.subarray(10))) return "The signature doesn't match the installer.";
  if (!verify(null, Buffer.concat([sig.subarray(10), Buffer.from(trusted)]), ed, Buffer.from(seal, "base64"))) return "The signature's version note was changed.";
  if (!trusted.split("\t").includes(`version:${v}`)) return `The installer wasn't signed as version ${v}.`;
  return null;
}

if (process.argv[2] === "notes") {
  const text = notes();
  if (!text) stop(`CHANGELOG.md has nothing under "## ${version}".`);
  console.log(text);
} else if (process.argv[2] === "manifest") {
  const name = "Command-Centre-setup.exe";
  const signature = read(`release/${name}.sig`).trim();
  const wrong = checkSignature(readFileSync(new URL(`release/${name}`, root)), signature, process.env.CC_UPDATE_KEY ?? "", version);
  if (wrong) stop(wrong);
  const url = `https://github.com/${process.env.CC_UPDATE_REPO}/releases/download/v${version}/${name}`;
  writeFileSync(new URL("release/latest.json", root), JSON.stringify({ version, notes: notes(), pub_date: new Date().toISOString(), platforms: { "windows-x86_64": { url, signature } } }, null, 2));
  console.log(`latest.json now offers version ${version}`);
}
