import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { API_ROOT, loadConfig, parseDotEnv } from "../src/config.js";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const envFile = (text: string) => {
  const dir = mkdtempSync(path.join(tmpdir(), "fudd-env-"));
  dirs.push(dir);
  const file = path.join(dir, ".env");
  writeFileSync(file, text);
  return file;
};

describe("config", () => {
  it("parses .env text", () => {
    expect(parseDotEnv('A=1\n# c\nB="two words"\nexport C=x # note\nD=\n')).toEqual({
      A: "1",
      B: "two words",
      C: "x",
      D: "",
    });
  });

  it("defaults", () => {
    const c = loadConfig({ FUDD_API_TOKEN: "t" }, null);
    expect(c).toEqual({
      token: "t",
      port: 8787,
      host: "127.0.0.1",
      dbPath: path.join(API_ROOT, "data/fudd.db"),
      timezone: "Asia/Kolkata",
      webDist: path.resolve(API_ROOT, "../web/dist"),
      appDir: path.resolve(API_ROOT, "./data/app"),
    });
  });

  it("loads the token from the .env file when it is not set, without overriding", () => {
    const file = envFile("FUDD_API_TOKEN=from-file\nPORT=9999\n");
    const env: NodeJS.ProcessEnv = { PORT: "1234" };
    const c = loadConfig(env, file);
    expect(c.token).toBe("from-file");
    expect(c.port).toBe(1234);
  });

  it("refuses to start without a token, or with a bad zone", () => {
    expect(() => loadConfig({}, null)).toThrow("FUDD_API_TOKEN");
    expect(() => loadConfig({ FUDD_API_TOKEN: "t", FUDD_TIMEZONE: "Nope/Nope" }, null)).toThrow("time zone");
  });
});
