import { promises as fs } from "node:fs";
import path from "node:path";
import { modelLibraryRoots } from "../../src/core/model-libraries.js";
import { hasDeepSeekEngine } from "./strata-deepseek-engine.js";
import { hasQwen4Engine } from "./strata-qwen4-engine.js";
import { verifyStrataControlVector } from "./strata-uncensored.js";
import { qwen4DrafterFile, STRATA_QWEN4_DRAFTERS, STRATA_QWEN4_MODEL_ID } from "../../src/core/catalog/models/strata-qwen4.js";
import { canUninstallStrata, resolvedStrataDirectory, strataManagedReceipt, strataInstalledRelease } from "./strata-installation.js";
import type { Settings, StrataPreparationStatus } from "../../src/types.js";
import { strataModelRoot, strataModelScanRoots, strataPreparationProfiles } from "../../src/core/strata-preparation.js";
import { strataEngineFilesForRevision, strataSourceFilesForRevision } from "../../src/core/catalog/dependencies/strata.js";

export interface StrataFileEvidence { size: number; header: string }
export type StrataFileInspector = (filename: string) => Promise<StrataFileEvidence | null>;

async function inspectFile(filename: string): Promise<StrataFileEvidence | null> {
  let file: Awaited<ReturnType<typeof fs.open>> | undefined;
  try {
    file = await fs.open(filename, "r");
    const stat = await file.stat();
    if (!stat.isFile()) return null;
    const header = Buffer.alloc(4);
    const read = await file.read(header, 0, 4, 0);
    return { size: stat.size, header: header.subarray(0, read.bytesRead).toString("ascii") };
  } catch { return null; }
  finally { await file?.close().catch(() => undefined); }
}

/** Bounded, read-only scan: weights get size/header checks; small software manifests and the vector are hashed. */
export async function scanStrataPreparation(
  settings: Pick<Settings, "strataInstallDirectory" | "strataModelDirectory" | "modelDirectory" | "comfyInstallDirectory" | "uiLocale"> & Partial<Pick<Settings, "modelDirectories">>,
  inspect: StrataFileInspector = inspectFile,
  resolvedModelDirectory = settings.modelDirectory
) {
  const installDirectory = resolvedStrataDirectory(settings);
  const modelDirectory = strataModelRoot(settings, resolvedModelDirectory);
  const release = strataInstalledRelease(installDirectory);
  const engineFiles = strataEngineFilesForRevision(release?.revision);
  const sourceFiles = strataSourceFilesForRevision(release?.revision);
  const files = await Promise.all([...sourceFiles, ...engineFiles].map(async (relativePath) => ({
    relativePath,
    present: Boolean(installDirectory && (await inspect(path.join(installDirectory, relativePath)))?.size)
  })));
  const profiles = strataPreparationProfiles(settings.uiLocale);
  // Shared projector is inspected once, not once per quant.
  const evidence = new Map<string, Promise<StrataFileEvidence | null>>();
  const valid = async (filename: string, component: typeof profiles[number]["components"][number]) => {
      if (!evidence.has(filename)) evidence.set(filename, inspect(filename));
      const file = await evidence.get(filename);
      const magic = component.expected === qwen4DrafterFile(STRATA_QWEN4_DRAFTERS.dflash2) ? "DF2P" : "GGUF";
      return file?.size === component.installGuide.bytes && file?.header === magic;
  };
  await Promise.all(profiles.map(async profile => {
    const roots = strataModelScanRoots(settings, resolvedModelDirectory, profile.id);
    // Native packers require every shard of one tensor set to live together.
    const shardGroups = new Map<string, typeof profile.components>();
    for (const component of profile.components) {
      const prefix = component.expected.match(/^(.*)-\d+-of-\d+\.gguf$/iu)?.[1];
      if (prefix) shardGroups.set(prefix, [...(shardGroups.get(prefix) ?? []), component]);
    }
    const chosen = new Map<string, string[]>();
    for (const group of shardGroups.values()) {
      const qwen4 = profile.id === STRATA_QWEN4_MODEL_ID;
      if ((!qwen4 && !settings.modelDirectories?.length) || group.length < 2) continue;
      const layouts = roots.flatMap(root => {
        const nested = group.map(component => path.join(root, component.expected));
        return qwen4 ? [nested, group.map(component => path.join(root, path.basename(component.expected)))] : [nested];
      });
      let complete: string[] | undefined;
      let partial: string[] | undefined;
      for (const layout of layouts) {
        const present = await Promise.all(group.map((component, index) => valid(layout[index], component)));
        if (present.some(Boolean)) partial ??= layout;
        if (present.every(Boolean)) { complete = layout; break; }
      }
      // Show downloaded shards from the first partial library without combining
      // separate libraries into a falsely complete tensor set.
      const selected = complete ?? partial;
      group.forEach((component, index) => chosen.set(component.expected, selected ? [selected[index]] : []));
    }
    await Promise.all(profile.components.map(async component => {
    for (const filename of chosen.get(component.expected) ?? roots.map(root => path.join(root, component.expected))) {
      if (!await valid(filename, component)) continue;
      component.found = true;
      component.matches = [filename];
      break;
    }
    }));
  }));
  for (const profile of profiles) profile.available = profile.components.every((component) => component.optional || component.found);
  const status: StrataPreparationStatus = {
    installedVersion: strataInstalledRelease(installDirectory)?.version,
    installedRevision: strataInstalledRelease(installDirectory)?.revision,
    installDirectory, modelDirectory, configuredInstallDirectory: settings.strataInstallDirectory.trim(), files,
    configuredModelDirectories: settings.modelDirectories ? [...settings.modelDirectories] : modelLibraryRoots(settings),
    configuredModelDirectory: settings.modelDirectory.trim(), configuredComfyInstallDirectory: settings.comfyInstallDirectory.trim(),
    managedUninstallable: await canUninstallStrata(settings, { protectedDirectories: [resolvedModelDirectory] }),
    managedInstalled: await strataManagedReceipt(installDirectory) && Boolean((await inspect(path.join(installDirectory, ".venv/Scripts/python.exe")))?.size),
    sourcePresent: files.slice(0, sourceFiles.length).every((file) => file.present),
    enginePresent: files.slice(sourceFiles.length).every((file) => file.present),
    deepSeekEnginePresent: await hasDeepSeekEngine(installDirectory),
    qwen4EnginePresent: await hasQwen4Engine(installDirectory),
    qwen4CommunityVectorPresent: Boolean(installDirectory) && await verifyStrataControlVector(installDirectory, "community", undefined, STRATA_QWEN4_MODEL_ID).then(() => true, () => false),
    scannedAt: new Date().toISOString()
  };
  return { status, profiles };
}
