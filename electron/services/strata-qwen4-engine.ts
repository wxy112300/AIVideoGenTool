import { createHash } from "node:crypto";
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { STRATA_QWEN4_ENGINE, STRATA_QWEN4_ENGINE_VERSION, STRATA_QWEN4_ENGINE_MANIFEST_SHA256, STRATA_QWEN4_PREVIOUS_MANIFESTS } from "../../src/core/catalog/dependencies/strata-qwen4.js";
import type { Translate } from "../../src/core/i18n.js";
import type { Settings } from "../../src/types.js";
import { checkInstallationCancelled } from "./installation-cancellation.js";
import { removeSoftwareArtifact } from "./software-update-cleanup.js";
import { prepareStrataDownloadCache } from "./strata-download-cache.js";

export const qwen4EngineDirectory = (install: string) => path.join(install, "engine-qwen4");

export async function qwen4EngineFiles(install: string, currentOnly = false): Promise<string[] | null> {
  if (!install) return null;
  const root = qwen4EngineDirectory(install);
  try {
    if (!(await fs.lstat(root)).isDirectory()) return null;
    const filename = path.join(root, "engine-component.json");
    const stat = await fs.lstat(filename);
    if (!stat.isFile() || stat.size > 65536) return null;
    const raw = await fs.readFile(filename);
    const manifest = JSON.parse(raw.toString("utf8"));
    const expectedHash = manifest.version === STRATA_QWEN4_ENGINE_VERSION ? STRATA_QWEN4_ENGINE_MANIFEST_SHA256
      : currentOnly ? undefined : STRATA_QWEN4_PREVIOUS_MANIFESTS[manifest.version];
    if (createHash("sha256").update(raw).digest("hex") !== expectedHash) return null;
    if (manifest.id !== "strata-q4-lite" || manifest.shape !== "q4_lite"
      || manifest.platform !== "windows-x86_64" || manifest.backend !== "cuda" || manifest.variant !== "cuda13") return null;
    const files: { path: string; bytes: number }[] = manifest.files;
    if (!["strata.exe", "strata-vision.exe"].every(name => files.some(file => file.path === name))) return null;
    for (const file of files) {
      if (path.isAbsolute(file.path) || file.path.split(/[\\/]/u).includes("..")) return null;
      const stat = await fs.lstat(path.join(root, file.path));
      if (!stat.isFile() || stat.size !== file.bytes) return null;
    }
    return ["engine-component.json", ...files.map(file => file.path)];
  } catch { return null; }
}

export async function hasQwen4Engine(install: string): Promise<boolean> {
  return (await qwen4EngineFiles(install)) !== null;
}

type Runtime = {
  download(url: string, destination: string, settings: Settings, onProgress?: (bytes: number) => void, onLog?: (message: string) => void, totalBytes?: number): Promise<void>;
  run(exe: string, args: string[], cwd: string, timeoutMs: number): Promise<string>;
  log(message: string): void;
};

export async function installQwen4Engine(install: string, source: string, settings: Settings, runtime: Runtime,
  t: Translate, progress: (bytes: number) => void, reuseFrom?: string): Promise<void> {
  const root = qwen4EngineDirectory(install);
  const python = path.join(install, ".venv", "Scripts", "python.exe");
  const verify = async () => {
    if (!await qwen4EngineFiles(install, true)) throw new Error("Qwen4 engine: incomplete package / manifest mismatch");
    await runtime.run(python, ["-B", "-c",
      "import sys; from pathlib import Path; from strata_control import engine_component as ec,signing; signing.install_component_verifier(signing.load_trusted_keys()); c=ec.read_manifest(Path(sys.argv[1]),'strata-q4-lite'); ec.verify_signature(c,{ec.ENV_REQUIRE_SIGNED:'1'}); ec.verify(c,full=True)", root],
    source, 120_000);
  };
  const reusable = reuseFrom ? await qwen4EngineFiles(reuseFrom, true) : null;
  if (reuseFrom && reusable) {
    try {
      for (const relative of reusable) {
        checkInstallationCancelled();
        const destination = path.join(root, relative);
        await fs.mkdir(path.dirname(destination), { recursive: true });
        await fs.copyFile(path.join(qwen4EngineDirectory(reuseFrom), relative), destination);
      }
      await verify();
      runtime.log(`Qwen4 engine ${STRATA_QWEN4_ENGINE_VERSION} · reused verified local component`);
      progress(STRATA_QWEN4_ENGINE.bytes);
      return;
    } catch (error) {
      checkInstallationCancelled();
      for (const relative of reusable) {
        await fs.unlink(path.join(root, relative)).catch(error => { if (error.code !== "ENOENT") throw error; });
      }
      runtime.log(`Qwen4 engine · ${String(error)}`);
    }
  }
  runtime.log(`Qwen4 engine ${STRATA_QWEN4_ENGINE_VERSION} · ${(STRATA_QWEN4_ENGINE.bytes / 1e6).toFixed(1)} MB`);
  const archive = await prepareStrataDownloadCache(path.dirname(install), runtime, STRATA_QWEN4_ENGINE, t);
  await runtime.download(STRATA_QWEN4_ENGINE.url, archive, settings, progress, runtime.log, STRATA_QWEN4_ENGINE.bytes);
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(archive)) { checkInstallationCancelled(); digest.update(chunk); }
  if ((await fs.stat(archive)).size !== STRATA_QWEN4_ENGINE.bytes || digest.digest("hex") !== STRATA_QWEN4_ENGINE.sha256) {
    await removeSoftwareArtifact(path.dirname(install), archive, runtime.log, undefined, t);
    throw new Error("Qwen4 engine: SHA-256 / size mismatch");
  }
  await fs.mkdir(root, { recursive: true });
  await runtime.run("tar.exe", ["-xzf", archive, "-C", root], install, 120_000);
  await verify();
  checkInstallationCancelled();
  await fs.unlink(archive).catch(() => undefined);
}
