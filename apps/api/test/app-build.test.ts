import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setup, type TestCtx } from "./helpers.js";

const APK = Buffer.from("PK-not-a-real-apk-".repeat(500));
const META = {
  versionCode: 7,
  versionName: "1.7",
  sizeBytes: APK.length,
  sha256: createHash("sha256").update(APK).digest("hex"),
};

let dir: string;
let t: TestCtx;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "fudd-app-"));
  t = setup({ appDir: dir });
});
afterEach(() => {
  t.close();
  rmSync(dir, { recursive: true, force: true });
});

const publish = (meta: unknown = META, apk: Buffer = APK) => {
  writeFileSync(path.join(dir, "android.apk"), apk);
  writeFileSync(path.join(dir, "android.json"), typeof meta === "string" ? meta : JSON.stringify(meta));
};

describe("android build", () => {
  it("is not found until a build is published", async () => {
    for (const p of ["/api/app/android", "/api/app/android/apk"]) {
      const res = await t.req("GET", p);
      expect(res.status, p).toBe(404);
      expect(((await res.json()) as any).error.code).toBe("not_found");
    }
  });

  it("is not found when no folder is configured", async () => {
    const bare = setup();
    expect((await bare.req("GET", "/api/app/android")).status).toBe(404);
    bare.close();
  });

  it("returns the published version", async () => {
    publish();
    const res = await t.req("GET", "/api/app/android");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()) as any).toEqual(META);
  });

  it("serves the APK bytes", async () => {
    publish();
    const res = await t.req("GET", "/api/app/android/apk");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/vnd.android.package-archive");
    expect(res.headers.get("content-length")).toBe(String(APK.length));
    const body = Buffer.from(await res.arrayBuffer());
    expect(createHash("sha256").update(body).digest("hex")).toBe(META.sha256);

    const head = await t.req("HEAD", "/api/app/android/apk");
    expect(head.status).toBe(200);
    expect(head.headers.get("content-length")).toBe(String(APK.length));
  });

  it("needs the token", async () => {
    publish();
    for (const p of ["/api/app/android", "/api/app/android/apk"]) {
      expect((await t.req("GET", p, undefined, {})).status, p).toBe(401);
    }
  });

  it("offers nothing when the files do not belong together", async () => {
    publish(META, Buffer.from("half-copied"));
    expect((await t.req("GET", "/api/app/android")).status).toBe(404);
    expect((await t.req("GET", "/api/app/android/apk")).status).toBe(404);
    for (const bad of ["not json", { ...META, versionCode: 0 }, { ...META, versionCode: 1.5 }, { ...META, sha256: "abc" }, { ...META, versionName: "" }]) {
      publish(bad);
      expect((await t.req("GET", "/api/app/android")).status).toBe(404);
    }
  });
});
