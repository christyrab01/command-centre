// Puts this version online. Started by "Release this version.cmd".
//
// The first time it also creates the GitHub repository and the signing key.
// The private half of the key goes from this PC straight to GitHub's secret
// store. It is never shown, and never part of the files that go online.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const NAME = "command-centre";
const KEYS = join(homedir(), "Command Centre signing key");
const KEY = join(KEYS, "command-centre.key");

class Stop extends Error {}
const step = (text) => console.log(`\n${text}`);

/** Runs a program and gives back what it said. */
function run(program, args, { input, show = false, may = false, cwd = root } = {}) {
  const options = { cwd, input, encoding: "utf8", stdio: show ? "inherit" : ["pipe", "pipe", "pipe"], maxBuffer: 1 << 28 };
  // On Windows npx is a script, which only starts through the command prompt.
  const r = program === "npx" && process.platform === "win32" ? spawnSync([program, ...args].join(" "), { ...options, shell: true }) : spawnSync(program, args, options);
  if (r.error) throw new Stop(`${program} couldn't be started: ${r.error.message}`);
  const said = { ok: r.status === 0, out: (r.stdout ?? "").trim(), err: (r.stderr ?? "").trim() };
  if (!said.ok && !may) throw new Stop(`This step failed: ${program} ${args.filter((x) => !/^-|^credential|^user\.|^commit\./.test(x)).slice(0, 2).join(" ")}\n${said.err || said.out}`);
  return said;
}
const gh = (args, more) => run("gh", args, more);
const git = (args, more) => run("git", args, more);

async function sayYes(question) {
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await ask.question(`${question}\nType yes to go ahead: `).finally(() => ask.close());
  return answer.trim().toLowerCase() === "yes";
}

const newer = (a, b) => {
  const [x, y] = [a, b].map((v) => v.replace(/^v/, "").split(".").map(Number));
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
};

function signIn() {
  step("1. Signing in to GitHub");
  const signedIn = gh(["auth", "status", "--hostname", "github.com"], { may: true }).ok;
  if (!signedIn) {
    console.log("GitHub opens in your browser. Copy the code shown here into that page.\n");
    gh(["auth", "login", "--hostname", "github.com", "--git-protocol", "https", "--web", "--scopes", "workflow"], { show: true });
  } else if (!/^x-oauth-scopes:.*\bworkflow\b/im.test(gh(["api", "-i", "user"]).out)) {
    console.log("GitHub needs one more permission, to set up the automatic build.\n");
    gh(["auth", "refresh", "--hostname", "github.com", "--scopes", "workflow"], { show: true });
  }
  const { login, id } = JSON.parse(gh(["api", "user"]).out);
  console.log(`Signed in as ${login}.`);
  return { login, id };
}

async function repository(repo) {
  step("2. The repository");
  const seen = gh(["repo", "view", repo, "--json", "visibility,isEmpty"], { may: true });
  if (!seen.ok) {
    if (!/could not resolve|not found/i.test(seen.err)) throw new Stop(`GitHub didn't answer as expected:\n${seen.err}`);
    const yes = await sayYes(
      `This creates a PUBLIC repository at github.com/${repo}.\n` +
      "Anyone will be able to see the app's source code and download the app.\n" +
      "Your boards, tasks and settings are not part of it: they stay on this PC.");
    if (!yes) throw new Stop("Nothing was created.");
    gh(["repo", "create", repo, "--public", "--description", "A personal command centre for Windows 11"]);
    console.log("Created.");
    return;
  }
  const { visibility, isEmpty } = JSON.parse(seen.out);
  if (visibility !== "PUBLIC") throw new Stop(`github.com/${repo} is private, so the app couldn't download updates from it. Nothing was changed.`);
  if (!isEmpty) {
    const conf = gh(["api", `repos/${repo}/contents/src-tauri/tauri.conf.json`, "--jq", ".content"], { may: true });
    if (!Buffer.from(conf.out, "base64").toString().includes("ie.christopher.commandcentre")) throw new Stop(`github.com/${repo} already holds something else. Nothing was changed.`);
  }
  console.log(`Using github.com/${repo}.`);
}

function signingKey(repo, online) {
  step("3. The signing key");
  const names = (what) => JSON.parse(gh([what, "list", "--repo", repo, "--json", "name"]).out || "[]").map((x) => x.name);
  const set = names("variable").includes("UPDATE_PUBLIC_KEY") ? gh(["variable", "get", "UPDATE_PUBLIC_KEY", "--repo", repo]).out : null;
  if (set && names("secret").includes("TAURI_SIGNING_PRIVATE_KEY")) {
    console.log("Already set up.");
    return;
  }
  if (!existsSync(KEY)) {
    // Copies already installed trust only the key they were built with.
    if (online) throw new Stop(`Versions are already online, signed with a key that isn't on this PC. Put your copy of the folder back at:\n  ${KEYS}`);
    mkdirSync(KEYS, { recursive: true });
    const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
    const cli = `@tauri-apps/cli@${lock.packages["node_modules/@tauri-apps/cli"].version}`;
    run("npx", ["--yes", cli, "signer", "generate", "--ci", "--write-keys", "command-centre.key"], { cwd: KEYS });
    if (!existsSync(KEY) || !existsSync(`${KEY}.pub`)) throw new Stop("The signing key wasn't created.");
    writeFileSync(join(KEYS, "Read me.txt"),
      "This key proves that an update to Command Centre really came from you.\r\n\r\n" +
      "Keep a copy of this folder somewhere safe, such as a USB stick.\r\n" +
      "Never send command-centre.key to anyone or put it online.\r\n");
  }
  if (online && set && set !== readFileSync(`${KEY}.pub`, "utf8").trim()) throw new Stop("The key on this PC isn't the one the installed copies trust, so nothing was changed.");
  gh(["secret", "set", "TAURI_SIGNING_PRIVATE_KEY", "--repo", repo], { input: readFileSync(KEY, "utf8").trim() });
  gh(["variable", "set", "UPDATE_PUBLIC_KEY", "--repo", repo], { input: readFileSync(`${KEY}.pub`, "utf8").trim() });
  console.log(`Set up. Keep a copy of this folder somewhere safe:\n  ${KEYS}`);
}

/** Puts the files online on top of what is already there. */
function upload(repo, { login, id }) {
  step(`4. Uploading version ${version}`);
  const url = `https://github.com/${repo}.git`;
  // Signs in as the account chosen above, whatever else is set up on this PC.
  const net = ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential"];
  if (!existsSync(join(root, ".git"))) git(["init", "--quiet", "--initial-branch=main"]);
  if (!git(["remote", "set-url", "origin", url], { may: true }).ok) git(["remote", "add", "origin", url]);
  const online = git([...net, "ls-remote", "--heads", "origin", "main"]).out.split(/\s/)[0];
  if (online) {
    git([...net, "fetch", "--quiet", "--depth=1", "origin", "main"]);
    const current = git(["rev-parse", "HEAD"], { may: true });
    if (current.ok && current.out !== git(["rev-parse", "FETCH_HEAD"]).out) {
      throw new Stop("This copy is not based on the latest main. Nothing was uploaded.");
    }
    git(["reset", "--quiet", "--soft", "FETCH_HEAD"]);
  }
  git(["add", "--all"]);
  const secret = git(["ls-files"]).out.split("\n").filter((f) => /^personal\/|\.key(\.pub)?$/.test(f));
  if (secret.length) throw new Stop(`These must not go online, so nothing was uploaded:\n  ${secret.join("\n  ")}`);
  if (!git(["diff", "--cached", "--quiet"], { may: true }).ok) {
    // A public history shouldn't show a private email address.
    git(["-c", `user.name=${login}`, "-c", `user.email=${id}+${login}@users.noreply.github.com`, "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", `Version ${version}`, "-m", "Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>"]);
  }
  const commit = git(["rev-parse", "HEAD"]).out;
  if (commit !== online) {
    git([...net, "push", "--quiet", "origin", "HEAD:refs/heads/main"]);
    console.log("Uploaded.");
  } else {
    // The same files as last time, so that build must have failed. Try again.
    gh(["workflow", "run", "release.yml", "--repo", repo, "--ref", "main"]);
    console.log("The files are already there. Building them again.");
  }
  return commit;
}

const wait = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));

async function build(repo, commit, before) {
  step("5. GitHub builds, checks and signs the app");
  let id;
  for (let i = 0; i < 40 && !id; i++) {
    const seen = gh(["run", "list", "--repo", repo, "--workflow", "release.yml", "--commit", commit, "--limit", "5", "--json", "databaseId"], { may: true });
    if (seen.ok) id = JSON.parse(seen.out || "[]").map((r) => r.databaseId).find((r) => !before.includes(r));
    if (!id) await wait(3);
  }
  if (!id) throw new Stop(`GitHub hasn't started yet. Look at github.com/${repo}/actions in a few minutes.`);
  console.log(`You can leave this window open, or follow along at\n  https://github.com/${repo}/actions/runs/${id}\n`);
  if (gh(["run", "watch", String(id), "--repo", repo, "--exit-status", "--interval", "15"], { show: true, may: true }).ok) return;
  const log = gh(["run", "view", String(id), "--repo", repo, "--log-failed"], { may: true });
  writeFileSync(join(root, "What went wrong.txt"), log.out || log.err);
  throw new Stop(`The build didn't pass, so nothing new is online.\nThe reason is in "What went wrong.txt" in this folder. Send that file to Claude.`);
}

/** Your own to-do list names were once part of the app's code. The code is
 *  public now, so they come in a folder that is never uploaded and go straight
 *  to the app's data on this PC. Lists you already have are left alone. */
function keepPersonal() {
  const mine = join(root, "personal", "library.json");
  const data = process.env.APPDATA && join(process.env.APPDATA, "ie.christopher.commandcentre");
  if (!data || !existsSync(mine) || existsSync(join(data, "library.json"))) return;
  mkdirSync(data, { recursive: true });
  copyFileSync(mine, join(data, "library.json"));
  console.log("Your to-do list names are kept on this PC only.");
}

async function main() {
  console.log(`Command Centre ${version}`);
  keepPersonal();
  const me = signIn();
  const repo = `${me.login}/${NAME}`;
  await repository(repo);
  const latest = gh(["release", "list", "--repo", repo, "--exclude-drafts", "--limit", "1", "--json", "tagName", "--jq", ".[0].tagName"]).out;
  if (latest && !newer(version, latest)) {
    console.log(`\nVersion ${latest.replace(/^v/, "")} is already online, so there is nothing to do.`);
    return;
  }
  signingKey(repo, Boolean(latest));
  const old = gh(["run", "list", "--repo", repo, "--limit", "50", "--json", "databaseId"], { may: true });
  const before = old.ok ? JSON.parse(old.out || "[]").map((r) => r.databaseId) : [];
  await build(repo, upload(repo, me), before);
  step(`Version ${version} is online.`);
  console.log(latest
    ? "Command Centre offers it by itself, or straight away under Settings > Updates."
    : `Install this copy once. After that, updates arrive in the app:\n  https://github.com/${repo}/releases/latest/download/Command-Centre-setup.exe`);
}

main().catch((e) => {
  console.error(`\n${e instanceof Stop ? e.message : e.stack}`);
  process.exitCode = 1;
});
