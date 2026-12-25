#!/usr/bin/env node
// Publishes a new Android build for the in-app update.
//
//   node publish.mjs
//
// It raises the build number in version.properties, builds a signed release APK, and puts it
// (with its version, size and SHA-256) in the folder the API serves: ../api/data/app, or
// FUDD_APP_DIR. When local.properties has fudd.appRemote=host:/folder (or FUDD_APP_REMOTE is
// set), it also copies both files to that folder over SSH: that is the server the phone uses.
// It also writes the two files of a GitHub Release to build/release/: fudd.apk and
// android.json. Upload both, with exactly those names, to a new release of the repo set in
// fudd.releaseRepo; phones look at releases/latest/download/android.json.
// Phones offer the update the next time the app opens.
// Needs JAVA_HOME (JDK 17) and the signing key from local.properties.

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const versionFile = path.join(here, 'version.properties')
const apk = path.join(here, 'app/build/outputs/apk/release/app-release.apk')
const outDir = path.resolve(here, process.env.FUDD_APP_DIR || '../api/data/app')
const releaseDir = path.join(here, 'build/release')
const localProps = existsSync(path.join(here, 'local.properties')) ? readFileSync(path.join(here, 'local.properties'), 'utf8') : ''
const remote = (process.env.FUDD_APP_REMOTE ?? /^fudd\.appRemote=(.+)$/m.exec(localProps)?.[1] ?? '').trim()

function fail(message) {
  console.error(`publish: ${message}`)
  process.exit(1)
}

const before = readFileSync(versionFile, 'utf8')
const current = Number(/^versionCode=(\d+)\s*$/m.exec(before)?.[1])
if (!Number.isInteger(current)) fail(`cannot read versionCode from ${versionFile}`)
const next = current + 1
writeFileSync(versionFile, `versionCode=${next}\n`)

const gradle = spawnSync(path.join(here, 'gradlew'), ['assembleRelease', '-q'], { cwd: here, stdio: 'inherit' })
if (gradle.status !== 0 || !existsSync(apk)) {
  // Put the number back, so a failed build does not use one up.
  writeFileSync(versionFile, before)
  fail(
    gradle.status !== 0
      ? 'the build failed (see above)'
      : 'no signed APK was built. Set fudd.storeFile and fudd.storePassword in local.properties.',
  )
}

const bytes = readFileSync(apk)
const meta = {
  versionCode: next,
  versionName: `1.${next}`,
  sizeBytes: bytes.length,
  sha256: createHash('sha256').update(bytes).digest('hex'),
}

// Write under temporary names, then rename, so the server never reads a half-written file.
mkdirSync(outDir, { recursive: true })
copyFileSync(apk, path.join(outDir, 'android.apk.tmp'))
writeFileSync(path.join(outDir, 'android.json.tmp'), JSON.stringify(meta, null, 2) + '\n')
renameSync(path.join(outDir, 'android.apk.tmp'), path.join(outDir, 'android.apk'))
renameSync(path.join(outDir, 'android.json.tmp'), path.join(outDir, 'android.json'))

console.log(`Published fudd ${meta.versionName} (build ${next}, ${(bytes.length / 1048576).toFixed(1)} MB) to ${outDir}`)

// The GitHub Release files: the same APK and JSON, named the way the app asks for them.
mkdirSync(releaseDir, { recursive: true })
copyFileSync(apk, path.join(releaseDir, 'fudd.apk'))
writeFileSync(path.join(releaseDir, 'android.json'), JSON.stringify(meta, null, 2) + '\n')
console.log(`GitHub Release files: ${path.join(releaseDir, 'fudd.apk')} and ${path.join(releaseDir, 'android.json')}`)

if (remote) {
  // Same rule on the server: upload under temporary names, then rename both.
  const at = remote.indexOf(':')
  if (at < 1 || !/^[\w.@-]+$/.test(remote.slice(0, at)) || !/^[\w./-]+$/.test(remote.slice(at + 1))) {
    fail(`fudd.appRemote must look like host:/folder, got "${remote}"`)
  }
  const [host, dir] = [remote.slice(0, at), remote.slice(at + 1)]
  const ssh = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15']
  const run = (cmd, args) => {
    const r = spawnSync(cmd, args, { stdio: 'inherit', timeout: 300_000 })
    if (r.status !== 0) fail(`could not copy the build to ${remote}. The build is in ${outDir}; run the publish again.`)
  }
  run('ssh', [...ssh, host, `mkdir -p '${dir}'`])
  run('scp', ['-q', ...ssh, path.join(outDir, 'android.apk'), `${host}:${dir}/android.apk.tmp`])
  run('scp', ['-q', ...ssh, path.join(outDir, 'android.json'), `${host}:${dir}/android.json.tmp`])
  run('ssh', [...ssh, host, `mv '${dir}/android.apk.tmp' '${dir}/android.apk' && mv '${dir}/android.json.tmp' '${dir}/android.json'`])
  console.log(`Copied to ${remote}`)
}
