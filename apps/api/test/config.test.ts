import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { API_ROOT, loadConfig, machineTimeZone, parseDotEnv, VERSION } from "../src/config.js";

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

  it("starts with no environment at all", () => {
    const c = loadConfig({}, null);
    expect(c).toEqual({
      port: 8787,
      host: "127.0.0.1",
      dbPath: path.join(API_ROOT, "data/fudd.db"),
      timezone: machineTimeZone(),
      trustProxy: false,
      webDist: path.resolve(API_ROOT, "../web/dist"),
      appDir: path.resolve(API_ROOT, "./data/app"),
    });
  });

  it("defaults the time zone to the machine's", () => {
    expect(machineTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    expect(loadConfig({ FUDD_TIMEZONE: "America/New_York" }, null).timezone).toBe("America/New_York");
  });

  it("reads FUDD_TRUST_PROXY", () => {
    expect(loadConfig({ FUDD_TRUST_PROXY: "1" }, null).trustProxy).toBe(true);
    expect(loadConfig({ FUDD_TRUST_PROXY: "true" }, null).trustProxy).toBe(true);
    expect(loadConfig({ FUDD_TRUST_PROXY: "0" }, null).trustProxy).toBe(false);
    expect(loadConfig({ FUDD_TRUST_PROXY: "" }, null).trustProxy).toBe(false);
    expect(() => loadConfig({ FUDD_TRUST_PROXY: "yes please" }, null)).toThrow("FUDD_TRUST_PROXY");
  });

  it("loads unset values from the .env file, without overriding", () => {
    const file = envFile("PORT=9999\nHOST=0.0.0.0\n");
    const env: NodeJS.ProcessEnv = { PORT: "1234" };
    const c = loadConfig(env, file);
    expect(c.port).toBe(1234);
    expect(c.host).toBe("0.0.0.0");
  });

  it("refuses a bad zone or port", () => {
    expect(() => loadConfig({ FUDD_TIMEZONE: "Nope/Nope" }, null)).toThrow("time zone");
    expect(() => loadConfig({ PORT: "70000" }, null)).toThrow("PORT");
  });

  it("reports the package version", () => {
    const pkg = JSON.parse(readFileSync(path.join(API_ROOT, "package.json"), "utf8"));
    expect(VERSION).toBe(pkg.version);
    expect(VERSION).toBe("1.8.0");
  });
});
