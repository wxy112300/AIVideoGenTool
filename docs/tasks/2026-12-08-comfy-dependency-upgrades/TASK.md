# ComfyUI 与依赖顺序升级

## Resume

- 2026-12-10 已复查并固定 ComfyUI-GGUF H3 `26.12.09` 和 H3 Motion Context `0.9.3` 的推荐安装提交。实际更新由用户在设置页触发。
- 本轮五项推荐版本已更新。日常 ComfyUI 已升级 JamePeng llama-cpp-python、MultiModal Prompt Nodes、H3 Motion Context 和 ComfyUI-piFlow。核心 v0.47.3 在隔离环境验收，日常 Desktop 核心仍使用现场分支。各工作流沿用原有最低兼容版本、模型权重和队列快照合同。
- 目标源码为官方 `e99239bf30d448c613b640a05e352dfe41d3834f`。现场 Desktop 核心报告 `0.47.0`，实际提交 `237920dcce5b5c100e91789f9058c486ceeb60cc`，工作区干净。它与目标共享 `v0.47.0` 祖先，正式 tag 独有 19 个提交，现场独有 43 个，涉及模型装载、预取、状态管理及采样。保留现有 Desktop 实例并在独立源码副本验收正式版。现场 Python 3.12.11、Torch `2.10.0+cu130`、Kitchen `0.2.42`、Aimdo `0.6.2`、PyAV `18.0.0`。候选进程从测试目录加载官方固定的 Aimdo `0.6.0` 和 frontend `1.59.15`。
- 检查通过到源码、依赖、AppApi 启动和在线 schema。157 项定向测试通过。首次并行运行全量单测时有三个用例失败，单独复查均通过。GPU 测试清理后重新执行 `npm.cmd run verify`，全量测试、干净构建、typecheck 与 440 项对比度检查通过。真实应用验证了提示词缺失拦截、补齐后的按钮入队和草稿修改不影响排队快照。
- 首次样片运行时，Studio 因显式模型根而复用了日常 ComfyUI 的 `user/input/temp/custom_nodes` 目录，队列、输出和子进程则独立。重试将核心和数据根放进测试目录，只通过模型库列表引用已有权重，已核实数据库和输出也在测试目录。前两次启用 DynamicVRAM 的 H3 样片均在首个采样步遇到显存压力，取消前未出片。两次均由真实 AppApi 取消，未观察到后端崩溃。
- 第三次只为隔离进程追加 `--disable-dynamic-vram`，沿用第二次的 360p／12 步／请求 1 秒／Spectrum 关闭／H3 FL2VA INT8 基模与 FP16 VAE。约 133 秒出片。真实 History 播放、返回和「继续」回填通过。ffprobe 读到 640×352、24 fps、39 帧、1.625 秒，附同长 32 kHz 双声道 AAC。三次测试窗口和 ComfyUI 端口均已关闭。
- `0.47.3` 推荐线及 Kitchen `0.2.42` 修复目标已更新。日常 Desktop 核心仍在原分支。普通启动参数下的 H3 成片、INT8 VAE 和 Continuum 多段生成尚未通过实跑。隔离对照的启动参数仅用于复现。

## llama-cpp-python 0.4.10

- 2026-12-09 用户提供按钮失败日志，pip 对 GitHub 官方 wheel 报 `CERTIFICATE_VERIFY_FAILED`，尚未替换旧包。安装器在匹配的 Windows wheel 遇到此类证书错误时改用系统 curl 和 Windows 信任库下载，再用 pip 从临时本地 wheel 安装并复检，TLS 校验保持开启。隔离 Electron 用测试 CA 复现同类故障，实际点「更新」后触发重试，从 `0.4.9+cu130` 升至 `0.4.10+cu130`，CUDA 自检通过，临时 wheel 和测试服务已清理。55 项定向、154 项邻接测试、构建和 440 项对比度检查通过。

- 2026-12-09 补验设置里的真实「更新」按钮。0.72.0 隔离 Electron 使用独立 Python 3.12／CUDA 13.0，从 `0.4.9+cu130` 通过正式入口停止隔离 ComfyUI、在线下载官方 wheel、安装 `0.4.10+cu130`、通过 CUDA 后端自检、重启并恢复接口。用时约 84 秒，卡片刷新为「重新安装」。日常 Python 仅读取产品探针，现为 `0.4.10+cu130` 且 GPU offload 就绪。早先日常替换走离线 wheel，单独保留这一验收边界。用户报告的重复失败缺对应安装终态日志。PK H3 RefMod Master 缺伴随节点包时注册备用 schema，实际调用该节点才需要依赖，不属于 pip 安装器。

- 固定 JamePeng `c5a76e9b180e520384b25ffda1740a043b91cee8`。官方 Git refs 与发行资产页确认六个 CUDA 变体均发布于 `20261205`，每个都有 CPython 3.10–3.14 的 Windows wheel，共 30 个。`cu132` 使用自己的构建，CUDA 12.5/12.7/12.9 保留显式回退。现用节点仍通过共享的高层 API 与 Qwen35/Gemma4 MTMD 处理器调用运行库。
- 本机使用 Python 3.12.11、Torch `2.10.0+cu130`。候选 `0.4.10+cu130` 与回退 `0.4.9+cu130` wheel 已按官方 SHA-256 校验。在所选 Python 中通过临时目录加载候选 DLL，安装器原生探针报告 `ready=true`、`gpuOffload=true`。已有 Qwen3.6 权重和投影文件；模型目录及 Writer 枚举里未找到 Gemma 4 权重，Writer 在线后端与 `Gemma4ChatHandler` 导入已通过。
- 版本选择、设置状态和安装器行为的 95 项定向测试通过。全量单测 3585 项通过；修正节点安装集成用例的旧 wheel 断言后，132 项集成测试、干净构建、typecheck 和 440 项对比度检查均通过。
- 使用与日常版本同提交的核心副本和现有节点，测试了缺提示词拦截及真实增强按钮。Qwen3.6 27B 的带一张图片和纯文本两次增强均成功，分别写回 1168 和 887 字符的提示词版本。两项均未触发视频队列。结合日志确认 I2VA/T2VA 路由与图片数。先关闭测试模型及服务，再离线用已校验 wheel 替换所选 ComfyUI Python 的 `llama-cpp-python`，并在实际 `site-packages` 中复核 `0.4.10+cu130`、CUDA `13.0`、GPU offload 和 Torch 未变。备有旧 wheel，未触发回退。Gemma 仍待已有权重的机器验收推理。
- [0.4.10 官方 cu130 发行资产](https://github.com/JamePeng/llama-cpp-python/releases/expanded_assets/v0.4.10-cu130-win-20261205) · [固定源码变更记录](https://github.com/JamePeng/llama-cpp-python/blob/c5a76e9b180e520384b25ffda1740a043b91cee8/CHANGELOG.md)

## MultiModal Prompt Nodes 1.0.17

- 现场基线为官方 `1.0.16`（`b305642`），本地已有 Studio 对 `vision_llm_node.py` 和 `local_gguf_utils.py` 的适配。官方 `1.0.17` 对应 `ec98dd78fd3a3eeeda893a98fcc4d3ff441ca19f`，推荐安装固定到此提交，已有版本最低兼容线仍为 `1.0.15`。上游增加 Qwen4、分片 GGUF 识别、纯文本非 thinking 和语言校正输出清理，Python 依赖下限未变。
- 在官方源码上回放真实安装补丁，重复应用后文件一致，21 个 Python 文件 AST 检查通过。候选与本机现有核心同提交，使用现场 `0.4.10+cu130`。在线 `VisionLLMNode` 包含图像、驻留控制及 16384 token schema 上限。真实按钮验证空输入拦截、Qwen3.6 带图及纯文本增强回写，诊断仅返回停止原因和 token 统计，两次均正常停止。释放模型后关闭隔离 App 和 ComfyUI。Qwen3.8/Qwen4 本机缺少对应应用模型，未实测这两项。
- 在真实安装事务中保留上游记录的 `api_key.txt`，已有同名不同内容仍由迁移冲突检查拦截。旧节点已备份，实际安装提交与两份适配源文件、版本和依赖声明均与实测候选一致，安装后复检共享 `0.4.10+cu130` CUDA 后端就绪。日常 ComfyUI 下次启动时加载新版节点。隔离端口均关闭。
- 全量门禁先通过 3586 项单测、132 项集成；补齐密钥迁移后重跑 173 项受影响测试、干净构建和 440 项对比度检查，均通过。
- [官方 1.0.17 发布说明](https://github.com/kantan-kanto/ComfyUI-MultiModal-Prompt-Nodes/releases/tag/v1.0.17)

## H3 Motion Context 0.9.2

- 现场基线为官方 `0.8.0`（`81f782e`）。官方 `0.9.2` 对应 `a2bc9596aa5f1783c8cb0a3b856fb941261aff89`，推荐安装固定到此提交。Python 下限为 3.10，无新增依赖。自 `0.9.0` 起默认 `hold=masked`，需要先前 latent 和 Motion Context 的 sampler 输出。Studio 在提交前按在线 schema 补齐 `hold=pinned`，原采样器接线有效，只有源视频也可续写。自定义图显式填写的值仍优先。
- 上游 0.9 系列加入 48 fps 独立输出、Geiru／Clip Record 和 Chain Upscale 扩展。0.9.2 修复上游示例加载 FL2VA 和 Ref2VA checkpoints 的问题。
- 上游节点测试通过视频帧、latent、音频对齐、latent slot 1 保存和读取、出片与磁盘规划。Geiru Drop 与 Clip Record 的测试在 Chain Upscale 分支分别遇到 `cut_at` 缺失和中间文件缺失。Studio 自带续写图不调用 Chain Upscale。
- 162 项定向测试、typecheck、3587 项全量单测及 132 项集成测试通过。隔离实例使用日常核心同一提交及已有 INT8 权重。真实按钮通过缺源视频拦截、History 继续回填及入队。已捕获只接视频帧的在线图，`hold=pinned`，sampler 保持原连接。首次仅追加 `--disable-dynamic-vram`，显存达到约 23.2 GiB，完成两个采样步后由 AppApi 取消。第二次使用 12 步，隔离进程追加 `--disable-dynamic-vram --cpu-vae --lowvram --disable-smart-memory`，将显存预留设为 3 GB。
- 纯视频续写经 GPU 采样及 CPU VAE 解码生成 640×352、24 fps、63 帧的 H.264 MP4（视频 2.625 秒，双声道 AAC 2.657 秒），同时保存含视频和音频张量的 JointAV。History 播放、返回和「继续」通过。下一条真实入队任务保留首段版本 ID，在线图从 `MiniMaxH3MotionContextLoadLatent` 的 slot 1 接入 `context_latent`，仍显式使用 `pinned`。
- 第二段实际加载首段 JointAV 并完成续写。ffprobe 读到 640×352、24 fps、87 帧的 H.264 MP4（视频 3.625 秒，双声道 AAC 3.657 秒）。History 播放与返回通过；两轮隔离窗口和端口均已关闭。此轮未覆盖普通启动参数和长片。
- 首轮全量单测与集成通过。最后一次并行全量运行中两个提示词旅程断言失败，单独复查的 63 项全部通过；随后干净构建、typecheck 和 440 项对比度检查通过。
- 日常 ComfyUI 已用 Studio 安装器更新到 `0.9.2`，实际提交与候选一致，`nodes.py`、`__init__.py` 和 `pyproject.toml` 逐字节校验通过。已备份旧版源码。安装无需新增 Python 包，现场 Torch `2.10.0+cu130` 和 `llama-cpp-python 0.4.10+cu130` 复核通过。日常服务下次启动时加载新版。
- [官方 0.9.2 发布说明](https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context/releases/tag/v0.9.2) · [官方变更记录](https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context/blob/v0.9.2/CHANGELOG.md)

## ComfyUI-piFlow 1.4.3

- 日常节点基线为官方 `1.4.2`（`e0ca46f`）。官方仓库当前无 GitHub Release 或 tags，按 `pyproject.toml` 和变更记录固定 `1.4.3` 源码提交 `f259c78d494b16536626617104383ec0d88c0960`。ComfyUI 下限仍为 `0.45.0`， Python 依赖声明未变。
- 运行源码只改了 DWD head：`norm_out` 改用传入的 `operations.LayerNorm`，修复关闭 DynamicVRAM 时的 BF16／FP16 类型冲突。节点注册名与参数接口沿用 1.4.2。
- 官方 1.5 示例改用新 adapter，并将两档采样参数统一为 `max_raw_t=1.0`、`final_step_size_scale=0.5`。Studio 原生 DWD、边界续写和 Continuum 仍采用各自的 1.0 adapter 及原配方。内置工作流的官方来源链接更新到 `workflows/legacy/pi-H3-1.0`。本机只有 1.0 的 2 步 DWD 权重，本轮依据文档和源码接入，按用户要求跳过测试和样片。
- Studio 安装器已将日常 piFlow 更新到固定提交，实际工作区干净，`sol_h3.py`、`__init__.py` 和 `pyproject.toml` 与候选一致。旧版已备份。Electron 安装器编译通过，日常服务下次启动时加载新版。
- [官方 1.4.3 变更记录](https://github.com/Lakonik/ComfyUI-piFlow/blob/f259c78d494b16536626617104383ec0d88c0960/README.md#changelog) · [pi-H3 官方配方](https://github.com/Lakonik/ComfyUI-piFlow/blob/f259c78d494b16536626617104383ec0d88c0960/docs/piH3.md)

## 2026-12-10 H3 节点推荐更新

- **ComfyUI-GGUF H3** 从实际安装 `26.11.16`（`3ae2b68`）推荐到 `26.12.09`（`81f36548bbe866dbf30053ff8fac6f8a49ccaa2c`）。上游加入 Ideogram 4.6，修复 Z-Image 的 Q4_CR_L／Q8_CR 转换，loader 追加 `model_name`。只读确认本机已有 Studio 别名补丁；CPU 导入候选并执行同一补丁，两个专用别名均可注册，现用 Q3 图持续连接 MODEL／CLIP 的输出槽 0，Python 依赖未变。[官方变更](https://github.com/molbal/ComfyUI-GGUF/releases/tag/v26-12-09)
- **H3 Motion Context** 从实际安装 `0.9.2`（`a2bc959`）推荐到 `0.9.3`（`96cc4d768499cec1228a932e88690c6b155ba4f7`）。Chain Upscale 在 Dynamic VRAM 下将模型的 RAM 副本保留到下一段，并可复用已带同组 LoRA 的 Nexus 模型。Studio 所用四个节点源码及依赖与 `0.9.2` 一致。上游 CPU 基础续写和 Chain Upscale 测试通过。后者第一次受 Windows 临时目录短路径影响，切换到隔离长路径后通过。[官方变更](https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context/releases/tag/v0.9.3)
- 两个候选只放在独立临时目录。日常节点等待用户点击更新，未运行真实权重加载或 GPU 生成。

## 来源

- [ComfyUI v0.47.3](https://github.com/Comfy-Org/ComfyUI/releases/tag/v0.47.3) · [固定依赖](https://github.com/Comfy-Org/ComfyUI/blob/v0.47.3/requirements.txt) · [现场提交与目标对比](https://github.com/Comfy-Org/ComfyUI/compare/237920dcce5b5c100e91789f9058c486ceeb60cc...v0.47.3)
- [上游 H3 在 Windows 下的 DynamicVRAM 报告](https://github.com/Comfy-Org/ComfyUI/issues/15628)
