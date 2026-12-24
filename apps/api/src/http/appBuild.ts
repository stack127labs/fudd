import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

/** The Android build the app can update itself to. Written by `apps/android/publish.mjs`. */
export interface AndroidBuild {
  versionCode: number;
  versionName: string;
  sizeBytes: number;
  sha256: string;
}

export const ANDROID_APK = "android.apk";
export const ANDROID_META = "android.json";

/**
 * The published build in `dir`, or null when there is none. The two files are replaced
 * one after the other, so a build only counts when the APK's size matches its metadata.
 */
export function readAndroidBuild(dir: string): AndroidBuild | null {
  const metaFile = path.join(dir, ANDROID_META);
  const apkFile = path.join(dir, ANDROID_APK);
  if (!existsSync(metaFile) || !existsSync(apkFile)) return null;
  let meta: Partial<AndroidBuild>;
  try {
    meta = JSON.parse(readFileSync(metaFile, "utf8")) as Partial<AndroidBuild>;
  } catch {
    return null;
  }
  const { versionCode, versionName, sizeBytes, sha256 } = meta;
  if (!Number.isInteger(versionCode) || (versionCode as number) < 1) return null;
  if (typeof versionName !== "string" || versionName === "") return null;
  if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256)) return null;
  if (!Number.isInteger(sizeBytes) || statSync(apkFile).size !== sizeBytes) return null;
  return { versionCode: versionCode as number, versionName, sizeBytes: sizeBytes as number, sha256 };
}

/** The APK as a download, or null when no build is published. */
export function androidApkResponse(dir: string, headOnly: boolean): Response | null {
  const build = readAndroidBuild(dir);
  if (!build) return null;
  const headers = {
    "Content-Type": "application/vnd.android.package-archive",
    "Content-Length": String(build.sizeBytes),
    "Content-Disposition": 'attachment; filename="fudd.apk"',
    "Cache-Control": "no-store",
  };
  if (headOnly) return new Response(null, { headers });
  const stream = Readable.toWeb(createReadStream(path.join(dir, ANDROID_APK))) as ReadableStream<Uint8Array>;
  return new Response(stream, { headers });
}
