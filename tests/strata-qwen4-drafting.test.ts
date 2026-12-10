import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createDefaultSettings } from "../src/core/defaults";
import { STRATA_QWEN4_DRAFTERS, STRATA_QWEN4_MODEL_ID } from "../src/core/catalog/models/strata-qwen4";
import { prepareQwen4Drafter, qwen4DraftConfig, qwen4DraftSources } from "../electron/services/strata-qwen4-drafting";
import * as preparation from "../electron/services/strata-model-preparation";
import { strataSourceDirectory } from "../electron/services/strata-installation";

const roots: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })));
});

it("honors saved Qwen4 acceleration priority, missing files and manual off", async () => {
  const settings = { ...createDefaultSettings(), promptModelId: STRATA_QWEN4_MODEL_ID, modelDirectory: path.resolve("library") };
  let hasDflash2 = true;
  const stat = vi.spyOn(fs, "stat").mockImplementation(async filename => {
    const dflash2 = String(filename).endsWith(STRATA_QWEN4_DRAFTERS.dflash2.filename);
    const size = dflash2 ? (hasDflash2 ? STRATA_QWEN4_DRAFTERS.dflash2.bytes : 0) : STRATA_QWEN4_DRAFTERS.mtp.bytes;
    return { isFile: () => true, size, mtimeMs: 1, ctimeMs: 1 } as Awaited<ReturnType<typeof fs.stat>>;
  });
  expect((await qwen4DraftSources(settings)).map(source => source.kind)).toEqual(["dflash2", "mtp"]);
  expect((await qwen4DraftSources({ ...settings, strataQwen4Drafting: "mtp" })).map(source => source.kind)).toEqual(["mtp", "dflash2"]);
  hasDflash2 = false;
  expect((await qwen4DraftSources(settings)).map(source => source.kind)).toEqual(["mtp"]);
  stat.mockClear();
  expect(await qwen4DraftSources({ ...settings, strataQwen4Drafting: "off" })).toEqual([]);
  expect(stat).not.toHaveBeenCalled();
});

it("uses the verified RadixArk pack in place and applies Qwen4's block-input tap", async () => {
  const install = await fs.mkdtemp(path.join(os.tmpdir(), "qwen4-dflash2-"));
  roots.push(install);
  const vocabulary = path.join(strataSourceDirectory(install), "data", "draft_vocab.bin");
  await fs.mkdir(path.dirname(vocabulary), { recursive: true });
  await fs.writeFile(vocabulary, Buffer.alloc(4));
  const filename = path.resolve("model-directory", STRATA_QWEN4_DRAFTERS.dflash2.filename);
  const facts = { filename, bytes: 222655488, mtimeMs: 1, ctimeMs: 1 };
  const verify = vi.spyOn(preparation, "verifyStrataAsset").mockResolvedValue({ ...facts, sha256: STRATA_QWEN4_DRAFTERS.dflash2.sha256 });
  const run = vi.fn();
  const signal = new AbortController().signal;
  const drafter = await prepareQwen4Drafter([{ ...facts, kind: "dflash2" }], "runtime.json", install, createDefaultSettings(), run, signal);
  expect(drafter).toEqual({ kind: "dflash2", filename, vocabulary });
  expect(verify).toHaveBeenCalledWith(filename, expect.objectContaining({ magic: "DF2P" }), signal, undefined, expect.any(Function));
  expect(run).not.toHaveBeenCalled();
  expect(qwen4DraftConfig(drafter!, ["--vision", "--spec", "2"])).toEqual({
    drafting: "manual",
    args: ["--vision", "--draft", "dflash2", "--draft-model", filename, "--draft-fallback", "none",
      "--mtp-draft-vocab", vocabulary,
      "--draft-tap", "block-input", "--spec", "6", "--draft-conf", "0.35"]
  });
});

it("falls back from an invalid DFlash2 file, converts the MTP once and leaves the base config intact", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "qwen4-drafting-"));
  roots.push(root);
  const config = path.join(root, "runtime.json");
  const filename = path.join(root, "mtp.gguf");
  await fs.writeFile(config, '{"drafting":"off"}');
  await fs.writeFile(filename, "GGUF");
  const { size: bytes, mtimeMs, ctimeMs } = await fs.stat(filename);
  const facts = { filename, bytes, mtimeMs, ctimeMs };
  const verify = vi.spyOn(preparation, "verifyStrataAsset").mockImplementation(async (_filename, asset) => {
    if (asset.magic === "DF2P") throw new Error("hash mismatch");
    return { ...facts, sha256: asset.sha256 };
  });
  const run = vi.fn<preparation.StrataModelPreparationRuntime["run"]>(async (_exe, args) => {
    expect(path.basename(args[1])).toBe("qwen4_mtp_rt.py");
    const directory = args[args.indexOf("--out") + 1];
    await Promise.all(["dense.bin", "dense.txt", "experts.bin", "experts.txt"].map(file => fs.writeFile(path.join(directory, file), "test")));
    return "";
  });
  const prepare = () => prepareQwen4Drafter(
    [{ ...facts, kind: "dflash2" }, { ...facts, kind: "mtp" }], config, root,
    { ...createDefaultSettings(), promptModelId: STRATA_QWEN4_MODEL_ID }, run, new AbortController().signal);
  const first = await prepare();
  expect(first).toMatchObject({ kind: "mtp" });
  expect(qwen4DraftConfig(first!, [])).toMatchObject({ drafting: "mtp", qwen4_mtp: first!.filename, qwen4_mtp_mode: "on" });
  expect(await prepare()).toEqual(first);
  expect(verify).toHaveBeenCalledTimes(3);
  expect(run).toHaveBeenCalledOnce();
  expect(await fs.readFile(config, "utf8")).toBe('{"drafting":"off"}');
});
