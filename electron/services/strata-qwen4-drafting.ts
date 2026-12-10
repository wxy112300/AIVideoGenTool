import { promises as fs } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { isStrataQwen4, qwen4DrafterFile, qwen4DraftingOrder, STRATA_QWEN4_DRAFTERS, type Qwen4DraftKind } from "../../src/core/catalog/models/strata-qwen4.js";
import { strataModelScanRoots } from "../../src/core/strata-preparation.js";
import type { Settings } from "../../src/types.js";
import { createNativeTranslator } from "../ui-translator.js";
import { strataSourceDirectory } from "./strata-installation.js";
import { verifyStrataAsset, type StrataModelPreparationRuntime, type StrataVerifiedAsset } from "./strata-model-preparation.js";

type DraftSource = Omit<StrataVerifiedAsset, "sha256"> & { kind: Qwen4DraftKind };
export type Qwen4Drafter =
  | { kind: "mtp"; filename: string }
  | { kind: "dflash2"; filename: string; vocabulary: string };

const mtpFiles = ["dense.bin", "dense.txt", "experts.bin", "experts.txt"];
const mtpPrefix = "qwen4-mtp-";

async function fileFacts(filename: string) {
  const stat = await fs.stat(filename);
  if (!stat.isFile() || stat.size <= 0) throw new Error(`Invalid file: ${path.basename(filename)}`);
  return { bytes: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs };
}

/** A bounded stat check lets the loaded model notice additions, removals and replacements. */
export async function qwen4DraftSources(settings: Settings, modelDirectory?: string): Promise<DraftSource[]> {
  if (!isStrataQwen4(settings.promptModelId) || settings.strataQwen4Drafting === "off") return [];
  const roots = strataModelScanRoots(settings, modelDirectory, settings.promptModelId);
  const sources: DraftSource[] = [];
  for (const kind of qwen4DraftingOrder(settings.strataQwen4Drafting)) {
    const asset = STRATA_QWEN4_DRAFTERS[kind];
    for (const root of roots) {
      const filename = path.join(root, qwen4DrafterFile(asset));
      const facts = await fileFacts(filename).catch(() => null);
      if (facts?.bytes !== asset.bytes) continue;
      sources.push({ kind, filename, ...facts });
    }
  }
  return sources;
}

async function mtpArtifacts(directory: string) {
  return Promise.all(mtpFiles.map(file => fileFacts(path.join(directory, file))));
}

async function prepareMtp(source: DraftSource, pack: string, install: string,
  settings: Settings, run: StrataModelPreparationRuntime["run"], signal: AbortSignal, onLog?: (message: string) => void) {
  const asset = STRATA_QWEN4_DRAFTERS.mtp;
  const expectedSource = { ...source, sha256: asset.sha256 };
  const entries = await fs.readdir(pack, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith(mtpPrefix)) continue;
    const directory = path.join(pack, entry.name);
    try {
      const receipt = JSON.parse(await fs.readFile(path.join(directory, "receipt.json"), "utf8"));
      if (isDeepStrictEqual(receipt.source, expectedSource)
        && isDeepStrictEqual(receipt.artifacts, await mtpArtifacts(directory))) return directory;
    } catch { /* Incomplete artifacts are never reused. */ }
  }
  const t = createNativeTranslator(settings.uiLocale).t;
  const verified = await verifyStrataAsset(source.filename, asset, signal, undefined, t);
  const directory = await fs.mkdtemp(path.join(pack, mtpPrefix));
  try {
    const tool = path.join(strataSourceDirectory(install), "tools", "qwen4_mtp_rt.py");
    await run(path.join(install, ".venv", "Scripts", "python.exe"),
      ["-B", tool, "--gguf", source.filename, "--out", directory, "--experts", "iq4_nl"],
      { cwd: install, timeoutMs: 600_000, signal, onLog, uiLocale: settings.uiLocale });
    signal.throwIfAborted();
    const current = await fileFacts(source.filename);
    if (!isDeepStrictEqual({ ...current, filename: source.filename, sha256: asset.sha256 }, verified))
      throw new Error("Qwen4 MTP file changed during preparation.");
    await fs.writeFile(path.join(directory, "receipt.json"), JSON.stringify({
      source: { ...verified, kind: source.kind }, artifacts: await mtpArtifacts(directory)
    }), { flag: "wx" });
    return directory;
  } catch (error) {
    await fs.rm(directory, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

/** Only the optional drafter is prepared. The verified trunk, tokenizer and PLE pack stay reusable. */
export async function prepareQwen4Drafter(sources: DraftSource[], configPath: string, install: string,
  settings: Settings, run: StrataModelPreparationRuntime["run"], signal: AbortSignal, onLog?: (message: string) => void): Promise<Qwen4Drafter | undefined> {
  const t = createNativeTranslator(settings.uiLocale).t;
  for (const source of sources) {
    const asset = STRATA_QWEN4_DRAFTERS[source.kind];
    try {
      signal.throwIfAborted();
      onLog?.(`Qwen4 · ${asset.label} · ${path.basename(source.filename)}`);
      if (source.kind === "mtp") {
        const filename = await prepareMtp(source, path.dirname(configPath), install, settings, run, signal, onLog);
        return { kind: source.kind, filename };
      }
      await verifyStrataAsset(source.filename, asset, signal, undefined, t);
      // Strata 0.2.29's GGUF engine still requires its bundled draft vocabulary
      // for DFlash2 without an MTP layer, even with the pack's own selector.
      const vocabulary = path.join(strataSourceDirectory(install), "data", "draft_vocab.bin");
      const { bytes } = await fileFacts(vocabulary);
      if (bytes % 4 !== 0) throw new Error("Invalid Strata draft vocabulary.");
      return { kind: source.kind, filename: source.filename, vocabulary };
    } catch (error) {
      signal.throwIfAborted();
      onLog?.(`Qwen4 · ${asset.label} skipped · ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

export function qwen4DraftConfig(drafter: Qwen4Drafter, args: string[]) {
  if (drafter.kind === "mtp") return { drafting: "mtp", qwen4_mtp: drafter.filename, qwen4_mtp_mode: "on" };
  // The file already has the exact upstream hash. Manual flags keep Strata
  // from writing a verification marker beside weights in the shared library.
  const spec = args.indexOf("--spec");
  return { drafting: "manual", args: [
    ...args.slice(0, spec), ...args.slice(spec + 2),
    "--draft", "dflash2", "--draft-model", drafter.filename, "--draft-fallback", "none",
    "--mtp-draft-vocab", drafter.vocabulary,
    "--draft-tap", "block-input", "--spec", "6", "--draft-conf", "0.35"
  ] };
}
