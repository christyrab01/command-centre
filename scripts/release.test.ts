import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error a plain script without types
import { checkSignature, notes, version } from "./release.mjs";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const signed = (file: string) => read(`src-tauri/tests/updates/${file}`);

describe("a release", () => {
  it("has the same version everywhere, and says what's new", () => {
    const found = [
      JSON.parse(read("src-tauri/tauri.conf.json")).version,
      /^version = "(.+)"/m.exec(read("src-tauri/Cargo.toml"))?.[1],
      /name = "command-centre"\r?\nversion = "(.+)"/.exec(read("src-tauri/Cargo.lock"))?.[1],
      JSON.parse(read("package-lock.json")).packages[""].version,
    ];
    expect(found).toEqual(Array(4).fill(version));
    expect(notes()).toMatch(/^- \w/);
  });
  it("reads only the asked version's notes", () => {
    const log = "# What's new\r\n\r\n## 1.1.0\r\n\r\n- Two\r\n\r\n## 1.0.0\r\n\r\n- One\r\n";
    expect([notes(log, "1.1.0"), notes(log, "1.0.0"), notes(log, "2.0.0")]).toEqual(["- Two", "- One", ""]);
  });
  it("goes out only with a signature the app will accept", () => {
    const file = readFileSync(new URL("../src-tauri/tests/updates/payload.bin", import.meta.url));
    const [sig, key, other] = [signed("payload.sig"), signed("test.pub"), signed("other.pub")];
    expect(checkSignature(file, sig, key, "9.9.9")).toBeNull();
    expect(checkSignature(file, sig, key, "9.9.10")).toMatch(/wasn't signed as/);
    expect(checkSignature(file, sig, other, "9.9.9")).toMatch(/don't belong together/);
    expect(checkSignature(Buffer.from("something else"), sig, key, "9.9.9")).toMatch(/doesn't match/);
    expect(checkSignature(file, sig, "", "9.9.9")).toMatch(/expected form/);
  });
});
