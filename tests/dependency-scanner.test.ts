import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  readLocalNodeVersion,
  scanCustomNodes
} from "../electron/services/dependency-scanner";
import { COMFYUI_GGUF_REVISION, customNodeDefinition, H3_AV_SERIALIZER_REVISION } from "../src/core/catalog/dependencies/nodes.js";
import { createDefaultState } from "../src/core/defaults";
import { prepareH3Gguf } from "../src/infrastructure/dependency-node-adapters";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      fs.rm(directory, { recursive: true, force: true })
    )
  );
});

describe("dependency scanner", () => {
  it.each([false, true])("keeps registration classification across languages (partial=%s)", async partial => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "node-scan-language-"));
    temporaryDirectories.push(root);
    const directory = path.join(root, "custom_nodes", "comfyui-kjnodes", "nodes");
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, "preview_override_node.py"), "class ModelPreviewOverrideKJ: pass");
    let baseline: unknown;
    for (const uiLocale of ["zh-CN", "en-US", "zh-TW"] as const) {
      const statuses = await scanCustomNodes(root,
        { ...createDefaultState().settings, uiLocale, comfyUrl: "http://127.0.0.1:1" },
        "", "", "", {}, { nodeIds: new Set(partial ? ["VRAM_Debug"] : []) });
      const node = statuses.find(item => item.id === "kjnodes")!;
      expect(node.compatibilityState).toBe(partial ? "error" : "warning");
      expect(node.runtimeRepairable).toBe(!partial);
      const facts = { loaded: node.loaded, installed: node.installed, runtimeVerified: node.runtimeVerified,
        runtimeRepairable: node.runtimeRepairable, missing: node.runtimeMissingNodeTypes,
        state: node.compatibilityState, directory: node.directory };
      if (baseline) expect(facts).toEqual(baseline); else baseline = facts;
      if (uiLocale === "en-US") {
        expect(node.loadError).toContain("Node files are installed, but the service");
        expect(node.loadError).not.toMatch(/[\p{Script=Han}]/u);
      }
      if (uiLocale === "zh-TW") expect(node.loadError).toContain("節點檔案已安裝");
    }
  });

  it("keeps the verified H3 GGUF commit readable after adaptation and still detects a different commit", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-h3-gguf-revision-"));
    temporaryDirectories.push(root);
    const directory = path.join(root, "custom_nodes", "ComfyUI-GGUF-H3");
    await fs.mkdir(path.join(directory, ".git", "objects"), { recursive: true });
    await fs.mkdir(path.join(directory, ".git", "refs"));
    const definition = customNodeDefinition("comfyui-gguf-h3")!;
    await fs.writeFile(path.join(directory, ".git", "HEAD"), `${definition.installRevision}\n`);
    await fs.writeFile(path.join(directory, "pyproject.toml"), `[project]\nversion = "${definition.recommendedVersion}"\n`);
    await fs.writeFile(path.join(directory, "nodes.py"), 'NODE_CLASS_MAPPINGS = {"UnetLoaderGGUFAdvanced": object, "CLIPLoaderGGUF": object}\n');
    await prepareH3Gguf(directory, () => {});
    const scan = async () => (await scanCustomNodes(root, { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:1" }, "", "", "", {}, {
      nodeIds: new Set(definition.nodeTypes)
    })).find(node => node.id === definition.id)!;
    expect(await scan()).toMatchObject({
      version: definition.recommendedVersion, detectedRevision: definition.installRevision,
      updateAvailable: false, updateNotice: "", loaded: true, loadError: ""
    });
    await fs.writeFile(path.join(directory, ".git", "HEAD"), `${"a".repeat(40)}\n`);
    expect(await scan()).toMatchObject({ detectedRevision: "a".repeat(40), updateAvailable: true });
  });

  it("keeps app H3 0.3.6 usable while recommending optional group-checkpoint support", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-h3-optional-group-"));
    temporaryDirectories.push(root);
    const directory = path.join(root, "custom_nodes", "LocalVideoStudio-H3");
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, "VERSION"), "0.3.6\n");
    const statuses = await scanCustomNodes(root, { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:1" }, "", "", "", {}, {
      nodeIds: new Set(customNodeDefinition("local-video-studio-h3-av")!.nodeTypes)
    });
    expect(statuses.find(node => node.id === "local-video-studio-h3-av")).toMatchObject({
      version: "0.3.6", loaded: true, updateAvailable: true, compatibilityState: "warning", loadError: ""
    });
  });
  it("offers a Continuum release update without treating the old recommended commit as incompatible", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-continuum-update-"));
    temporaryDirectories.push(root);
    const directory = path.join(root, "custom_nodes", "ComfyUI-H3-Continuum");
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, "pyproject.toml"), '[project]\nversion = "3.9.1"\n');
    const statuses = await scanCustomNodes(root, { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:1" });
    const continuum = statuses.find(node => node.id === "h3-continuum")!;
    expect(continuum).toMatchObject({ version: "3.9.1", recommendedVersion: "3.10.4", updateAvailable: true, compatibilityState: "warning", loadError: "" });
    expect(continuum.updateNotice).toContain("当前 v3.9.1，推荐 v3.10.4");
    expect(continuum.updateNotice).not.toContain("revision");
  });
  it("offers offline Writer repair for the old shared-runtime upper bound and clears it after adaptation", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-writer-runtime-bound-"));
    temporaryDirectories.push(root);
    const directory = path.join(root, "custom_nodes", "ComfyUI-MiniMaxH3-Prompt-Writer", "backend", "models");
    await fs.mkdir(directory, { recursive: true });
    const filename = path.join(directory, "gguf_adapters.py");
    await fs.writeFile(filename, "    return parsed >= adapter.minimum_runtime and parsed < (0, 4, 0)\n");
    const settings = { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:1" };
    const scan = async () => (await scanCustomNodes(root, settings)).find((node) => node.id === "minimax-h3-prompt-writer")!;
    expect((await scan()).updateNotice).toContain("llama-cpp-python 0.4.x");
    await fs.writeFile(filename, "    return parsed >= adapter.minimum_runtime and parsed < (0, 5, 0)\n");
    expect((await scan()).updateNotice).not.toContain("llama-cpp-python 0.4.x");
  });

  it("rejects same-version GGUF forks and restores readiness only for the maintained source and pin", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-gguf-source-"));
    temporaryDirectories.push(root);
    const directory = path.join(root, "custom_nodes", "ComfyUI-GGUF");
    await fs.mkdir(path.join(directory, ".git"), { recursive: true });
    await fs.mkdir(path.join(directory, ".git", "objects"));
    await fs.mkdir(path.join(directory, ".git", "refs"));
    await fs.writeFile(path.join(directory, "pyproject.toml"), '[project]\nversion = "2.0.0"\n');
    const pin = COMFYUI_GGUF_REVISION;
    await fs.writeFile(path.join(directory, ".git", "HEAD"), `${pin}\n`);
    const settings = { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:1" };
    const scan = async () => (await scanCustomNodes(root, settings))
      .find((node) => node.id === "comfyui-gguf")!;
    const config = path.join(directory, ".git", "config");
    await fs.writeFile(config, '[remote "origin"]\n url = https://github.com/city96/ComfyUI-GGUF.git\n');
    expect(await scan()).toMatchObject({
      version: "2.0.0", loaded: false, updateAvailable: true,
      compatibilityState: "error", loadError: expect.stringContaining("来源不匹配")
    });
    await fs.writeFile(config, "");
    expect((await scan()).loadError).toContain("来源未确认");
    await fs.writeFile(config, '[remote "origin"]\n url = https://github.com/leejet/ComfyUI-GGUF.git\n');
    expect(await scan()).toMatchObject({ loaded: true, updateAvailable: false, detectedRevision: pin });
    await fs.writeFile(path.join(directory, ".git", "HEAD"), "373048b8403a7820620065210a691263d4da0a61\n");
    expect(await scan()).toMatchObject({
      loaded: true, updateAvailable: true, compatibilityState: "warning", loadError: ""
    });
    await fs.writeFile(path.join(directory, ".git", "HEAD"), `${"a".repeat(40)}\n`);
    expect(await scan()).toMatchObject({ loaded: false, updateAvailable: true,
      loadError: expect.stringContaining("revision 不匹配") });
  });

  it("reads local node versions from package-owned metadata in priority order", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-node-version-"));
    temporaryDirectories.push(root);
    const fixtures = [
      ["pyproject", "pyproject.toml", '[project]\nversion = "1.2.3"\n', "1.2.3"],
      ["package", "package.json", '{"version":"2.3.4"}', "2.3.4"],
      ["version-file", "VERSION", "v3.4.5\n", "3.4.5"],
      ["python", "__init__.py", '__version__ = "4.5.6"\n', "4.5.6"],
      ["python-version", "version.py", 'PACKAGE_VERSION = "5.6.7"\n', "5.6.7"]
    ] as const;
    for (const [name, filename, content, expected] of fixtures) {
      const directory = path.join(root, name);
      await fs.mkdir(directory);
      await fs.writeFile(path.join(directory, filename), content, "utf8");
      expect(await readLocalNodeVersion(directory)).toMatchObject({ version: expected });
    }
  });

  it("runs the H3 Prompt Writer status, model, and diagnostics probe after service startup", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-h3-runtime-scan-"));
    temporaryDirectories.push(comfyRoot);
    const writerDirectory = path.join(
      comfyRoot,
      "custom_nodes",
      "ComfyUI-MiniMaxH3-Prompt-Writer"
    );
    await fs.mkdir(writerDirectory, { recursive: true });
    await fs.writeFile(
      path.join(writerDirectory, "pyproject.toml"),
      '[project]\nversion = "0.3.2"\n',
      "utf8"
    );
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/object_info")) {
        return new Response(JSON.stringify({}), { status: 200 });
      }
      if (url.endsWith("/h3studio/status")) {
        return new Response(JSON.stringify({ version: "0.3.2" }), { status: 200 });
      }
      if (url.endsWith("/h3studio/models")) {
        return new Response(JSON.stringify({ models: [{ id: "gemma.gguf" }] }), { status: 200 });
      }
      if (url.endsWith("/h3studio/runtime/gguf/diagnostics")) {
        return new Response(JSON.stringify({ diagnostics: { status: "ready" } }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });

    const statuses = await scanCustomNodes(
      comfyRoot,
      { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:8188" },
      "",
      "http://127.0.0.1:8188"
    );
    const writer = statuses.find((status) => status.id === "minimax-h3-prompt-writer");

    expect(writer).toMatchObject({
      installed: true,
      runtimeVerified: true,
      loaded: true,
      loadError: "",
      updateAvailable: true,
      updateNotice: expect.stringContaining("推荐 v0.5.1"),
      compatibilityState: "warning",
      runtimeNotice: expect.stringContaining("发现 1 个模型")
    });
    expect(writer?.compatibilityNotice).toContain("推荐 v0.5.1");
  });

  it("uses Prompt Writer runtime endpoints when object_info is temporarily unavailable", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-h3-runtime-evidence-"));
    temporaryDirectories.push(comfyRoot);
    const writerDirectory = path.join(
      comfyRoot,
      "custom_nodes",
      "ComfyUI-MiniMaxH3-Prompt-Writer"
    );
    await fs.mkdir(writerDirectory, { recursive: true });
    await fs.writeFile(
      path.join(writerDirectory, "pyproject.toml"),
      '[project]\nversion = "0.3.2"\n',
      "utf8"
    );
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/object_info")) {
        return new Response("starting", { status: 503 });
      }
      if (url.endsWith("/h3studio/status")) {
        return new Response(JSON.stringify({ version: "0.3.2" }), { status: 200 });
      }
      if (url.endsWith("/h3studio/models")) {
        return new Response(JSON.stringify({ models: [{ id: "gemma.gguf" }] }), { status: 200 });
      }
      if (url.endsWith("/h3studio/runtime/gguf/diagnostics")) {
        return new Response(JSON.stringify({ diagnostics: {
          status: "ok",
          gpu_offload: false,
          backend: null
        } }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });

    const statuses = await scanCustomNodes(
      comfyRoot,
      { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:8188" },
      "",
      "http://127.0.0.1:8188"
    );
    const writer = statuses.find((status) => status.id === "minimax-h3-prompt-writer");

    expect(writer).toMatchObject({
      installed: true,
      runtimeVerified: true,
      loaded: true,
      loadError: "",
      compatibilityState: "warning",
      runtimeNotice: expect.stringContaining("未加载 CUDA 后端")
    });
  });

  it("marks an installed Prompt Writer with an HTTP endpoint failure as repairable", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-h3-runtime-failed-"));
    temporaryDirectories.push(comfyRoot);
    const writerDirectory = path.join(
      comfyRoot,
      "custom_nodes",
      "ComfyUI-MiniMaxH3-Prompt-Writer"
    );
    await fs.mkdir(writerDirectory, { recursive: true });
    await fs.writeFile(
      path.join(writerDirectory, "pyproject.toml"),
      '[project]\nversion = "0.4.1"\n',
      "utf8"
    );
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/object_info")) {
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });

    const statuses = await scanCustomNodes(
      comfyRoot,
      { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:8188" },
      "",
      "http://127.0.0.1:8188"
    );
    const writer = statuses.find((status) => status.id === "minimax-h3-prompt-writer");

    expect(writer).toMatchObject({
      installed: true,
      loaded: false,
      runtimeVerified: true,
      runtimeRepairable: true,
      loadError: "MiniMax H3 Prompt Writer 运行接口不可用（HTTP 404）"
    });
  });

  it("recognizes installed nodes while ComfyUI is offline", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-node-scan-"));
    temporaryDirectories.push(comfyRoot);
    const kjNodesDirectory = path.join(comfyRoot, "custom_nodes", "ComfyUI-KJNodes");
    await fs.mkdir(path.join(kjNodesDirectory, "nodes"), {
      recursive: true
    });
    await fs.writeFile(
      path.join(kjNodesDirectory, "nodes", "preview_override_node.py"),
      "class ModelPreviewOverrideKJ:\n    pass\n",
      "utf8"
    );
    const settings = {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    };

    const statuses = await scanCustomNodes(comfyRoot, settings);
    const kjNodes = statuses.find((status) => status.id === "kjnodes");
    const flashVsr = statuses.find((status) => status.id === "flashvsr");
    const multimodal = statuses.find((status) => status.id === "comfyui-multimodal-prompt-nodes");

    expect(kjNodes).toMatchObject({
      installed: true,
      runtimeVerified: false,
      loaded: true,
      directory: kjNodesDirectory
    });
    expect(flashVsr).toMatchObject({
      installed: false,
      runtimeVerified: false,
      loaded: false
    });
    expect(multimodal).toMatchObject({
      bulkInstall: true,
      minimumVersion: "1.0.15",
      runtimeRequirement: expect.stringContaining("预编译 wheel")
    });
  });

  it("does not expose withdrawn H3 Optimizations in the active scan", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-h3-memory-scan-"));
    temporaryDirectories.push(comfyRoot);
    const directory = path.join(comfyRoot, "custom_nodes", "H3-Optimizations");
    await fs.mkdir(path.join(directory, "h3_optimizations"), { recursive: true });
    await fs.writeFile(
      path.join(directory, "pyproject.toml"),
      "[project]\nname = 'h3-optimizations'\nversion = '0.2.20'\n",
      "utf8"
    );
    await fs.writeFile(
      path.join(directory, "h3_optimizations", "public_nodes.py"),
      "NODE_CLASS_MAPPINGS = {'H3MemoryOptimization': H3MemoryOptimization}\n",
      "utf8"
    );

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    });
    expect(statuses.some((status) => status.id === "h3-optimizations")).toBe(false);
    expect(directory).toContain("H3-Optimizations");
  });

  it("does not select duplicate withdrawn H3 Optimizations directories", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-h3-memory-duplicates-"));
    temporaryDirectories.push(comfyRoot);
    const first = path.join(comfyRoot, "custom_nodes", "manual-h3-memory");
    const second = path.join(comfyRoot, "custom_nodes", "H3-Optimizations");
    for (const directory of [first, second]) {
      await fs.mkdir(path.join(directory, "h3_optimizations"), { recursive: true });
      await fs.writeFile(
        path.join(directory, "h3_optimizations", "memory_migration_node.py"),
        "class H3MemoryOptimization: pass\n",
        "utf8"
      );
    }

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    });
    expect(statuses.some((status) => status.id === "h3-optimizations")).toBe(false);
    expect(first).toContain("manual-h3-memory");
    expect(second).toContain("H3-Optimizations");
  });

  it("marks an offline KJNodes installation without the H3 preview node for update", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-kjnodes-scan-"));
    temporaryDirectories.push(comfyRoot);
    await fs.mkdir(path.join(comfyRoot, "custom_nodes", "ComfyUI-KJNodes"), {
      recursive: true
    });

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    });
    const kjNodes = statuses.find((status) => status.id === "kjnodes");

    expect(kjNodes).toMatchObject({
      installed: true,
      runtimeVerified: false,
      loaded: true,
      updateAvailable: true
    });
    expect(kjNodes?.loadError).toBe("");
    expect(kjNodes?.updateNotice).toContain("H3 TAE 实时预览节点");
  });

  it("marks a fully unregistered KJNodes package as runtime repairable", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-kjnodes-runtime-"));
    temporaryDirectories.push(comfyRoot);
    const kjNodesDirectory = path.join(comfyRoot, "custom_nodes", "comfyui-kjnodes");
    await fs.mkdir(path.join(kjNodesDirectory, "nodes"), { recursive: true });
    await fs.writeFile(
      path.join(kjNodesDirectory, "nodes", "preview_override_node.py"),
      "class ModelPreviewOverrideKJ:\n    pass\n",
      "utf8"
    );
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).endsWith("/object_info")) {
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });

    const statuses = await scanCustomNodes(
      comfyRoot,
      { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:8188" },
      "",
      "http://127.0.0.1:8188"
    );
    const kjNodes = statuses.find((status) => status.id === "kjnodes");

    expect(kjNodes).toMatchObject({
      installed: true,
      runtimeVerified: true,
      loaded: false,
      runtimeMissingNodeTypes: ["VRAM_Debug", "PathchSageAttentionKJ"],
      runtimeRepairable: true
    });
  });

  it("does not repair a package when at least one baseline node registered", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-kjnodes-partial-"));
    temporaryDirectories.push(comfyRoot);
    const kjNodesDirectory = path.join(comfyRoot, "custom_nodes", "comfyui-kjnodes");
    await fs.mkdir(path.join(kjNodesDirectory, "nodes"), { recursive: true });
    await fs.writeFile(
      path.join(kjNodesDirectory, "nodes", "preview_override_node.py"),
      "class ModelPreviewOverrideKJ:\n    pass\n",
      "utf8"
    );
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).endsWith("/object_info")) {
        return new Response(JSON.stringify({ VRAM_Debug: {} }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });

    const statuses = await scanCustomNodes(
      comfyRoot,
      { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:8188" },
      "",
      "http://127.0.0.1:8188"
    );
    const kjNodes = statuses.find((status) => status.id === "kjnodes");

    expect(kjNodes).toMatchObject({
      runtimeMissingNodeTypes: ["PathchSageAttentionKJ"],
      runtimeRepairable: false
    });
  });

  it("marks an unpatched Qwen-VL node for the Desktop stdout repair while offline", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-qwenvl-scan-"));
    temporaryDirectories.push(comfyRoot);
    const nodeDirectory = path.join(comfyRoot, "custom_nodes", "comfyui_qwenvl_lora");
    await fs.mkdir(nodeDirectory, { recursive: true });
    await fs.writeFile(
      path.join(nodeDirectory, "nodes.py"),
      "class QwenVLModelLoader:\n    pass\n\n    print('loading')\n",
      "utf8"
    );

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    });
    const qwenVl = statuses.find((status) => status.id === "comfyui-qwenvl-lora");

    expect(qwenVl).toMatchObject({
      installed: true,
      loaded: true,
      updateAvailable: true,
      compatibilityState: "warning"
    });
    expect(qwenVl?.updateNotice).toContain("Bad file descriptor");
  });

  it("marks MultiModal Prompt Nodes without Qwen3.8 projector discovery for repair", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-multimodal-scan-"));
    temporaryDirectories.push(comfyRoot);
    const nodeDirectory = path.join(
      comfyRoot,
      "custom_nodes",
      "ComfyUI-MultiModal-Prompt-Nodes"
    );
    await fs.mkdir(nodeDirectory, { recursive: true });
    await Promise.all([
      fs.writeFile(
        path.join(nodeDirectory, "pyproject.toml"),
        '[project]\nversion = "1.0.15"\n',
        "utf8"
      ),
      fs.writeFile(
        path.join(nodeDirectory, "vision_llm_node.py"),
        "def _infer_is_qwen35(model_name_lower):\n    return 'qwen3.6' in model_name_lower\n",
        "utf8"
      ),
      fs.writeFile(
        path.join(nodeDirectory, "local_gguf_utils.py"),
        "def discover_local_gguf_models():\n    pass\n",
        "utf8"
      )
    ]);

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    });
    const multimodal = statuses.find(
      (status) => status.id === "comfyui-multimodal-prompt-nodes"
    );

    expect(multimodal).toMatchObject({
      installed: true,
      loaded: true,
      updateAvailable: true,
      compatibilityState: "warning"
    });
    expect(multimodal?.updateNotice).toContain("Qwen3.8");
    expect(multimodal?.updateNotice).toContain("一键修复");
    expect(multimodal?.compatibilityNotice).toBe(multimodal?.updateNotice);
  });

  it("marks a Qwen3.8-compatible MultiModal node without adaptive detail expansion for repair", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-multimodal-budget-scan-"));
    temporaryDirectories.push(comfyRoot);
    const nodeDirectory = path.join(
      comfyRoot,
      "custom_nodes",
      "ComfyUI-MultiModal-Prompt-Nodes"
    );
    await fs.mkdir(nodeDirectory, { recursive: true });
    await Promise.all([
      fs.writeFile(
        path.join(nodeDirectory, "pyproject.toml"),
        '[project]\nversion = "1.0.16"\n',
        "utf8"
      ),
      fs.writeFile(
        path.join(nodeDirectory, "vision_llm_node.py"),
        [
          "class VisionLLMNode:",
          "    def _infer_is_qwen35(self, model_path):",
          "        model_name_lower = model_path.lower()",
          "        return any(family in model_name_lower for family in (\"qwen35\", \"qwen3.5\", \"qwen36\", \"qwen3.6\", \"qwen38\", \"qwen3.8\"))"
        ].join("\n"),
        "utf8"
      ),
      fs.writeFile(
        path.join(nodeDirectory, "local_gguf_utils.py"),
        "def _is_mmproj_filename(file_name):\n    return file_name.startswith('mmproj')\n",
        "utf8"
      )
    ]);

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    });
    const multimodal = statuses.find(
      (status) => status.id === "comfyui-multimodal-prompt-nodes"
    );

    expect(multimodal).toMatchObject({
      installed: true,
      loaded: true,
      updateAvailable: true,
      compatibilityState: "warning"
    });
    expect(multimodal?.updateNotice).toContain("32K 上下文/16K");
    expect(multimodal?.updateNotice).toContain("安全诊断");
  });

  it("offers an update when the installed node is below the catalog recommendation", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-spectrum-scan-"));
    temporaryDirectories.push(comfyRoot);
    const spectrumDirectory = path.join(
      comfyRoot,
      "custom_nodes",
      "ComfyUI-Spectrum-MiniMax-H3"
    );
    await fs.mkdir(spectrumDirectory, { recursive: true });
    await fs.writeFile(
      path.join(spectrumDirectory, "pyproject.toml"),
      '[project]\nversion = "0.2.6"\n',
      "utf8"
    );

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    }, "0.2.7");
    const spectrum = statuses.find((status) => status.id === "spectrum-minimax-h3");

    expect(spectrum).toMatchObject({
      installed: true,
      loaded: true,
      version: "0.2.6",
      minimumVersion: "0.2.1",
      recommendedVersion: "0.2.30",
      latestVersion: "0.2.7",
      updateAvailable: true,
      loadError: ""
    });
    expect(spectrum?.updateNotice).toContain("当前 v0.2.6，推荐 v0.2.30");
  });

  it.each([
    { id: "flashvsr", directory: "ComfyUI-FlashVSR", version: "1.1.1", latest: "1.1.2", actionable: false },
    { id: "frame-interpolation", directory: "ComfyUI-Frame-Interpolation", version: "1.0.11", latest: "1.0.12", actionable: true },
    { id: "comfyui-multimodal-prompt-nodes", directory: "ComfyUI-MultiModal-Prompt-Nodes", version: "1.0.16", latest: "1.0.17", actionable: true }
  ])("updates $id only when there is a catalog recommendation", async ({ id, directory, version, latest, actionable }) => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-generic-node-release-"));
    temporaryDirectories.push(comfyRoot);
    const nodeDirectory = path.join(
      comfyRoot,
      "custom_nodes",
      directory
    );
    await fs.mkdir(nodeDirectory, { recursive: true });
    await fs.writeFile(
      path.join(nodeDirectory, "pyproject.toml"),
      `[project]\nversion = "${version}"\n`,
      "utf8"
    );

    const statuses = await scanCustomNodes(
      comfyRoot,
      { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:1" },
      "",
      "",
      "",
      { [id]: latest }
    );
    expect(statuses.find((status) => status.id === id)).toMatchObject({
      version,
      latestVersion: latest,
      updateAvailable: actionable
    });
  });

  it("does not present catalog versions as an observed latest release after invalid or failed checks", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-release-name-scan-"));
    temporaryDirectories.push(comfyRoot);
    await fs.mkdir(path.join(comfyRoot, "custom_nodes", "ComfyUI-Frame-Interpolation"), {
      recursive: true
    });

    const statuses = await scanCustomNodes(
      comfyRoot,
      { ...createDefaultState().settings, comfyUrl: "http://127.0.0.1:1" },
      "",
      "",
      "",
      { "frame-interpolation": "models" }
    );

    expect(statuses.find((status) => status.id === "frame-interpolation")?.latestVersion).toBe("");
    expect(statuses.find((status) => status.id === "kjnodes")?.latestVersion).toBe("");
  });

  it("keeps an installed node with an unreadable version in a warning state without a false update", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-version-warning-"));
    temporaryDirectories.push(comfyRoot);
    const spectrumDirectory = path.join(
      comfyRoot,
      "custom_nodes",
      "ComfyUI-Spectrum-MiniMax-H3"
    );
    await fs.mkdir(spectrumDirectory, { recursive: true });

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    });
    const spectrum = statuses.find((status) => status.id === "spectrum-minimax-h3");

    expect(spectrum).toMatchObject({
      installed: true,
      loadError: "",
      compatibilityState: "warning",
      compatibilityNotice: expect.stringContaining("未读取到版本号"),
      updateAvailable: false
    });
  });

  it("keeps Motion Context 0.3.1 as the minimum, recommends 0.6.2, and reports renamed duplicate copies", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-motion-context-scan-"));
    temporaryDirectories.push(comfyRoot);
    const customNodesRoot = path.join(comfyRoot, "custom_nodes");
    const primaryDirectory = path.join(customNodesRoot, "ComfyUI-H3-Motion-Context");
    const duplicateDirectory = path.join(customNodesRoot, "h3-motion-context-fork");
    await fs.mkdir(primaryDirectory, { recursive: true });
    await fs.mkdir(duplicateDirectory, { recursive: true });
    await fs.writeFile(
      path.join(primaryDirectory, "pyproject.toml"),
      '[project]\nversion = "0.3.0"\n',
      "utf8"
    );
    await fs.writeFile(
      path.join(duplicateDirectory, "nodes.py"),
      "class MiniMaxH3MotionContext:\n"
        + "class MiniMaxH3MotionContextTrim:\n"
        + "class MiniMaxH3MotionContextSaveLatent:\n"
        + "class MiniMaxH3MotionContextLoadLatent:\n",
      "utf8"
    );

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    }, "0.2.16", "", "");
    const motionContext = statuses.find((status) => status.id === "h3-motion-context");

    expect(motionContext).toMatchObject({
      installed: true,
      directory: primaryDirectory,
      version: "0.3.0",
      minimumVersion: "0.3.1",
      recommendedVersion: "0.9.3",
      latestVersion: "",
      updateAvailable: true,
      compatibilityState: "error",
      duplicateDirectories: [duplicateDirectory]
    });
    expect(motionContext?.compatibilityNotice).toContain("2 个 H3 Motion Context 副本");
  });

  it("surfaces the v0.9.3 recommendation without rejecting the v0.3.1 fallback", async () => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-motion-context-recommendation-"));
    temporaryDirectories.push(comfyRoot);
    const directory = path.join(comfyRoot, "custom_nodes", "ComfyUI-H3-Motion-Context");
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(
      path.join(directory, "pyproject.toml"),
      '[project]\nversion = "0.3.1"\n',
      "utf8"
    );

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    });
    const motionContext = statuses.find((status) => status.id === "h3-motion-context");

    expect(motionContext).toMatchObject({
      installed: true,
      version: "0.3.1",
      minimumVersion: "0.3.1",
      recommendedVersion: "0.9.3",
      latestVersion: "",
      updateAvailable: true,
      compatibilityState: "warning",
      updateNotice: expect.stringContaining("当前 v0.3.1，推荐 v0.9.3")
    });
  });

  it.each(["0.2.2", "0.3.4"])("reports outdated H3 package revision %s during offline scans", async (installedRevision) => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-h3-revision-scan-"));
    temporaryDirectories.push(comfyRoot);
    const customNodesRoot = path.join(comfyRoot, "custom_nodes");
    const serializerDirectory = path.join(customNodesRoot, "LocalVideoStudio-H3");
    const upscalerDirectory = path.join(customNodesRoot, "h3-latent-upscaler");
    await fs.mkdir(serializerDirectory, { recursive: true });
    await fs.mkdir(upscalerDirectory, { recursive: true });
    await fs.writeFile(path.join(serializerDirectory, "__init__.py"), "NODE_CLASS_MAPPINGS = {}", "utf8");
    await fs.writeFile(path.join(serializerDirectory, "VERSION"), `${installedRevision}\n`, "utf8");
    await fs.writeFile(path.join(upscalerDirectory, "nodes.py"), "NODE_CLASS_MAPPINGS = {}", "utf8");

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    });
    const serializer = statuses.find((status) => status.id === "local-video-studio-h3-av");
    const upscaler = statuses.find((status) => status.id === "h3-latent-upscaler");

    expect(serializer).toMatchObject({
      installed: true,
      detectedRevision: installedRevision,
      installRevision: H3_AV_SERIALIZER_REVISION,
      versionSource: "VERSION",
      compatibilityState: "error",
      updateAvailable: true
    });
    expect(upscaler).toMatchObject({
      installed: true,
      installRevision: "a5ed6e9586f0b14250a0018f78568e0076e4bd9d",
      compatibilityState: "error",
      loadError: expect.stringContaining("revision 不匹配")
    });
  });

  it.each([
    { id: "frame-interpolation", directory: "ComfyUI-Frame-Interpolation", version: "1.0.11", head: "26545cc2dd95bc3d27f056016300673bdeee78f5" },
    { id: "kjnodes", directory: "comfyui-kjnodes", version: "1.5.6", head: "3775437db9f8ab0cca54d1afc79d589a9a27feb7" },
    { id: "tessera", directory: "ComfyUI-Tessera", version: "1.0.0", head: "930c882a17fb9a494308ac0f19ed3a73fa9a4ce0" },
    { id: "inpaint-nodes", directory: "comfyui-inpaint-nodes", version: "1.4.4", head: "5b7681746fe19e563113d27366ba85236bc1ba5b" },
    { id: "ltx-video", directory: "ComfyUI-LTXVideo", version: "1.0.0", head: "ac4d99839020b983e956a8ab67ec38aec1b6e65a" },
    { id: "minimax-h3-prompt-writer", directory: "ComfyUI-MiniMaxH3-Prompt-Writer", version: "0.4.9", head: "be692a495ac347634fef9334502477c93f2ba86e" },
    { id: "plaguekind-h3-sla", directory: "ComfyUI-PlagueKind-Nodes", version: "1.6.10", head: "f30339eb697c5d82ff227eac209bda0538122520" },
    { id: "comfyui-gguf", directory: "ComfyUI-GGUF", version: "2.0.0", head: "373048b8403a7820620065210a691263d4da0a61" },
    { id: "mmh3-ultimate-upscale", directory: "Comfyui-MMH3-UltimateUpscale", version: "0.0.5", head: "d91be5ac41797a3789b4765cdb6eb6d9129a4a4d" }
  ])("marks outdated $id checkout ($head) as updateAvailable", async ({ id, directory, version, head }) => {
    const comfyRoot = await fs.mkdtemp(path.join(os.tmpdir(), `aivideo-outdated-${id}-`));
    temporaryDirectories.push(comfyRoot);
    const nodeDirectory = path.join(comfyRoot, "custom_nodes", directory);
    await fs.mkdir(path.join(nodeDirectory, ".git", "objects"), { recursive: true });
    await fs.mkdir(path.join(nodeDirectory, ".git", "refs"));
    await fs.writeFile(path.join(nodeDirectory, ".git", "HEAD"), `${head}\n`, "utf8");
    await fs.writeFile(path.join(nodeDirectory, "pyproject.toml"), `[project]\nversion = "${version}"\n`, "utf8");
    if (id === "comfyui-gguf") {
      await fs.writeFile(path.join(nodeDirectory, ".git", "config"), '[remote "origin"]\n\turl = https://github.com/leejet/ComfyUI-GGUF.git\n', "utf8");
    }

    const statuses = await scanCustomNodes(comfyRoot, {
      ...createDefaultState().settings,
      comfyUrl: "http://127.0.0.1:1"
    });
    const node = statuses.find((status) => status.id === id);

    expect(node).toMatchObject({
      installed: true,
      updateAvailable: true
    });
    if (id === "comfyui-gguf" || id === "mmh3-ultimate-upscale") {
      expect(node).toMatchObject({ loaded: true, compatibilityState: "warning", loadError: "" });
    }
  });
});
