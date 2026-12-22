import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const json = (path: string) => JSON.parse(readFileSync(new URL("../" + path, import.meta.url), "utf8"));

const directives = (policy: string) =>
  Object.fromEntries(policy.split(";").map((part) => part.trim().split(/\s+/)).map(([name, ...sources]) => [name, sources.sort()]));

test("the desktop policy is the web policy plus only the Tauri IPC sources", () => {
  const web: string = json("vercel.json").headers[0].headers.find((h: { key: string }) => h.key === "Content-Security-Policy").value;
  const security = json("src-tauri/tauri.conf.json").app.security;
  const expected = directives(web);
  expected["connect-src"] = [...expected["connect-src"], "ipc:", "http://ipc.localhost"].sort();
  assert.deepEqual(directives(security.csp), expected);
  // Tauri가 style-src에 nonce를 붙이면 'unsafe-inline'이 무시되어 화면의 인라인 스타일이 모두 차단된다.
  assert.deepEqual(security.dangerousDisableAssetCspModification, ["style-src"]);
});
