# 2026-12-16 ComfyUI 与插件依赖批量推荐升级

## Resume

- 修复批量更新后的兼容误报。保留已验证的 GGUF 和 MMH3 旧提交作为兼容更新来源，Konohamaru 恢复 `video2dlssnr v1.3` 与原 HDR 管道。新增按提交和来源标注的节点版本显示。

- **范围/时间**：2026-12-15/16 盘点并按“跨机器点击更新按钮可安全完成”的标准更新 13 项依赖推荐、兼容补丁与文档；不改动本机日常 `custom_nodes`/`.venv`/Strata 实例，不 bump `package.json`，当前硬件条件下暂不跑真实 GPU 生成。
- **未动条目与理由**：`llama-cpp-python`（JamePeng Windows wheel 仍为 `0.4.10` / `20261205`，无新版资产）、`minimax-h3-learned-upscaler`（上游仅改 2D 与文档）、`comfyui-dlss-frame-interpolation` 节点仓库（仅新增 Linux PRIME 脚本）、仅有文档/测试提交或 0 ahead 节点保持不变。
- **未验边界**：本次证据层停留在 `source` + `files` + 静态补丁回放 + Vitest 单测 + `npm.cmd run verify`（构建/typecheck/对比度）；真实 ComfyUI 启动后的 `/object_info`、pip 联网安装、Strata `0.2.31`/Qwen4 `0.1.79` 推理、`video2dlssnr v1.4.1` 实片及 MMH3 `0.1.0` GPU 生成仍待后续目标环境验收。

## 升级清单与身份

| 组件 | 旧推荐 / 基线 | 新推荐固定身份 | 跨机“更新”关键保障 | 证据层 |
| --- | --- | --- | --- | --- |
| ComfyUI Core | `0.47.3` | `0.49.0`（`81ede5430d`，Release `v0.49.0`） | 保留各工作流原有最低版本 | source / unit |
| comfy-kitchen | `0.2.42` | `0.2.44`（PyPI） | `h3ComfyKitchenInstallRequirement` 升至 `0.2.44`，保留 `>=0.2.39` | source / unit |
| Strata + Qwen4 | `0.2.29` / `0.1.77` | `0.2.31`（`53f58154dc32c889d34be7ccd2a0985fc4fa97c7`）/ Qwen4 `0.1.79`（`v0.2.30`） | `STRATA_RELEASES` 与 `STRATA_COMPATIBLE_PACK_REVISIONS` 保留 `0.2.29`，复用 Flash-Next `0.1.73`、DeepSeek `0.1.59` 与既有 pack | source / unit |
| MiniMax H3 Prompt Writer | `0.4.9`（`be692a495a`） | `0.5.1`（`13ecd9bc393668363935d3e243806230f6539884`） | 7 个受管理补丁文件对 `0.5.1` 静态回放与幂等通过，`/h3studio/*` 保留 | source / unit |
| PlagueKind H3 SLA | `1.6.10`（`f30339eb69`） | `1.7.4`（`6f143cb7b87cb3e93f4c6006134272cdbbdd5c4a`） | `H3SLAAttention` 输入契约向后兼容，无新增依赖 | source / unit |
| ComfyUI Inpaint Nodes | `1.4.4` | `1.5.0`（`c0801942cf3c1ccdd5d56cf338d8b2b479572999`） | 固定 `installRevision`，既有 LaMa 节点不变 | source / unit |
| ComfyUI-LTXVideo | `rolling` | `1.1.1`（`ced6bad92b82f90028e1e1fd5a37527302550fc5`） | `nodeHasOnlyAppPatch` 新增 `ltx-video` 识别，升级后自动重新套用 `patchLtxAudioVaeCompatibility` | source / unit |
| MMH3 Ultimate Upscale | `0.0.5`（`d91be5ac41`） | `0.1.0`（`c10e114aedd74cde458adcca43ed53dd47f7bd69`） | `patchMmh3UltimateUpscaleSource` 同时兼容 `0.0.5`（识别旧工作区）与 `0.1.0`（保留 `k0 not in cut_seams`） | source / unit |
| video2dlssnr (DLSS5) | `v1.3` | `v1.4.1`（247,413,258 bytes，SHA-256 `4eda7e13d1d6...98b`） | 移除已废弃 `--nr-global-tone` 与 `--nr-hdr`，并在 8-bit 管道下显式拦截 `preserve_hdr` | source / unit |
| ComfyUI-GGUF (leejet) | `373048b840` | `ff8d48666758866bcc9e93b22e1e07cb636e084f` | `loader.py` 新增 Qwen3.5 文本编码器映射，节点/依赖不变 | source / unit |
| ComfyUI-KJNodes | `1.5.6`（未 pin） | `1.5.6`（`01cec8f4519e35fdbd4f3e40c8e72bcf3fe692db`） | 新增 `installRevision`（`recommended`），触发 `3775437d` 等旧安装更新 | source / unit |
| ComfyUI Frame Interpolation | `1.0.11`（未 pin） | `1.0.11`（`1dc610da0a3785753c8746eea1ffda77db1b2665`） | 新增 `installRevision`（`recommended`），拉取 RIFE `#144`/`#145` 修复 | source / unit |
| Tessera | `1.0.0`（未 pin） | `1.0.0`（`1e35ce7726e79298384f494d32e4ae3902bc0fab`） | 新增 `installRevision`（`recommended`），拉取性能优化与示例修复 | source / unit |

## 验证记录

- 修复复核。读取运行中的 ComfyUI 节点接口，再以修正后的扫描器读取本机节点。DLSS5 运行文件校验通过，GGUF 与 MMH3 已加载并可更新，Writer、KJNodes、LTXVideo、Tessera 均在原提交上正常加载。联网确认 GGUF 上游源码声明为 `2.0.0`，Writer 的 GitHub 发布为 `0.5.0`，LTXVideo 发布为 `1.1.1`。开发工作区的定向测试、类型检查、隔离构建及对比度检查通过。未触发节点更新或重启当前窗口。
- **静态与单测验证（已通过）**：
  - `npm.cmd run test:unit -- --maxWorkers=2`：355 个测试文件、3,627 项测试全部通过。
  - `npm.cmd run test:integration`：7 个集成测试文件、134 项测试全部通过（含 `dependency-installer`、`konohamaru-runtime`、`dlss5-runtime`、`aetherscale-runtime`）。
  - `npm.cmd run build`（含 `typecheck`、renderer/web 构建与 Electron 编译）：通过，无报错。
  - `npm.cmd run verify:ux-ui-contrast`：440 项对比度检查（desktop 420 + lan 20）全部通过。
- **未验证边界**：本机未启动 ComfyUI，未修改当前机器日常 `custom_nodes` / `.venv` / Strata 运行目录；真实在线 `/object_info`、pip 联网安装、Strata `0.2.31` / Qwen4 `0.1.79` 推理、`video2dlssnr v1.4.1` 实片与 MMH3 `0.1.0` GPU 生成需在目标机器验收。

## 后续最小验收建议

1. 在装有可用 GPU 的机器打开 Settings，分别验证节点批量「更新」与 Strata「更新」后的本地目录 SHA、`/object_info` 与 CUDA 自检。
2. 针对 `Strata 0.2.31` + Qwen4 `0.1.79`、`video2dlssnr v1.4.1` SDR 视频放大、以及 `MMH3 0.1.0` 1440p 分块做最小真实生成对照。

## Strata 0.2.32 与节点更新前验收

- 已补 `harness:app -- audit-node-upgrade` 与升级 skill。使用新版 Electron、真实 AppApi 和隔离 checkout 中的旧 GGUF `373048b8` 完成离线验收。旧节点无兼容性错误，推荐更新至 `ff8d4866`，设置卡片主按钮可用且显示「更新」，本机／推荐／上游源码均显示 `v2.0.0`。相同版本号下由提交差异驱动更新。日常 ComfyUI 节点没有被此验收修改。
- 已通过应用安装事务把本机受管理 Strata 从 0.2.29 更新到 0.2.32（`5b5df5c206da229f3b68069034b8f85d7eff482b`）。主引擎与 Qwen4 独立引擎均为 0.1.81，固定归档和清单与官方一致，Qwen4 验签通过。DeepSeek 0.1.59 复用并通过校验。来源见 [Strata 0.2.32](https://github.com/Niko1221/Strata/releases/tag/v0.2.32)。
- 本机 FlashNext 与 Qwen4 已有 pack 通过新版校验并迁移配置和收据，派生文件记录不变；DeepSeek 的已有 pack 通过校验。保留已接入的 UD-Q4_K_XL 路线，统一引擎路线、新量化和上游新增推测解码能力未启用。本轮完成构建、187 项定向测试、真实软件安装和 pack 复核，未运行 GPU 推理。此前 0.2.31 的待验项由此版本接续。

## 2026-12-17 VideoHelperSuite 1.7.11 与 Strata 0.2.33

- VideoHelperSuite 官方源码 `079c7abc852394afeec2f516696b13372e23fb35` 收紧编码参数与输出路径校验，Python 依赖和既有 H.264 图参数相同。Registry 的 `1.7.11` 条目仍待审，版本栏报告上游源码。升级前用真实 Electron、隔离旧节点 `1.7.10` 验证更新按钮可点击。经原安装事务更新本机，复扫识别固定提交、无需更新。使用本机 ComfyUI Python 核对六个节点 schema，并用新版包在 CPU 编码短片，ffprobe 确认 8 fps H.264 与 AAC。安装时保留应用的 batch 补丁与 Git 提交；以往来源不明的 Manager 备份保留。
- Strata 从本机 `0.2.32` 升到官方 `0.2.33`（`4f07a6b1`）。主引擎和 Qwen4 Windows CUDA 13 独立引擎均为 `0.1.83`，归档和组件清单与官方一致。已有 FlashNext、Qwen4 pack 通过新版校验，迁移配置和收据后派生文件记录仍一致；DeepSeek `0.1.59` 组件和已有 pack 验证通过。沿用 Studio 的 Qwen4 路线和现有专家 profile。本轮没有下载模型或做 GPU 推理。
- 构建、类型检查、对比度检查通过。完整 `verify` 在并发单测中遇到超时和已有的 MMH3 文案断言差异，按本次范围另跑定向测试。

## 2026-12-19 llama-cpp-python 0.4.11 与 Strata 0.2.35

- JamePeng `0.4.11` Windows wheel（20261219）已覆盖原支持的六条 CUDA 版本线。本机通过应用安装器从 `0.4.10+cu130` 更新至 `0.4.11+cu130`，CPython 3.12、CUDA 动态后端和 H3 Prompt Writer API 兼容检查通过。更新前旧版 CUDA 自检通过。
- Strata 官方 `0.2.35`（`1503ce9f`）包含 NemoChonk 支持、GGUF 导入和请求处理修复。官方 feed 对现用 Windows NVIDIA FlashNext/Qwen4 仍指定 `0.2.34` 发布的引擎 `0.1.84`，本机已按该组合安装并校验归档和组件。保留独立 Qwen4 路线、DeepSeek 0.1.59、以及已校验的三种模型 pack；已有派生文件记录一致。新版 Python server 可正常导入并解析命令参数，未添加新模型或下载权重。
- 八个定向测试文件共 307 项通过，typecheck 与本地构建通过。本轮未进行 GPU 模型推理或完整 verify。
