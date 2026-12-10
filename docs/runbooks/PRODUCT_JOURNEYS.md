# 从用户操作到实现与验收

类型：架构与操作导航；状态：current；核对日期：2026-09-27。
范围：当前生产 renderer、AppApi、队列与模型路线。产品承诺仍由 [Architecture](../ARCHITECTURE_CONTRACT.md)、[UX](../UX_CONTRACT.md)、[Workflow](../WORKFLOW_CONTRACT.md) 定义；本页解释连接关系，不复制模型版本/文件清单。

先读总图，然后只读本次场景。用 `npm.cmd run harness:app -- list` 列场景，`npm.cmd run harness:app -- guide extend` 获取编辑入口、focused 命令和验收项。路由数据在 [journeys.mjs](../../scripts/harness/journeys.mjs)，路径存在性由测试检查。旧归档不再是理解 Extend 的首站。

## 总图：哪些层回答哪些问题

History 视频删除：普通确认 → 后端核对所选文件与最新引用 → 无引用直接删除／有引用列出关联对象二次确认 → 取消不删，明确确认后仅删所选目标；关联作品/草稿/队列保留，允许数据缺失并沿用 Extend 检查/回退。确认期间目标或关联变化须重新确认，不级联删除整个 Continuum Run。验收覆盖单条、版本、批量与辅助文件，见 [资产删除地图](ASSET_LIFECYCLE.md#4-用户能删除什么)。

外部浏览路线见 [LAN 浏览](#lan-browser)，不经过生成队列或 ComfyUI。

```mermaid
flowchart TD
  U[用户 / DOM 自动化] --> C[Create: 图生视频 / Extend / 图片编辑]
  U --> H[History: 视频资产 / 图片项目 / 版本详情]
  U --> S[Settings: 模型 / Prompt / 运行时 / 加速]
  C --> D[独立可变草稿 + 当前 draft 投影]
  H -->|重新编辑 / Extend| D
  H -->|Upscale 对话框| R[源 assetId + versionId + request]
  D --> V[view-model: 输入 / workflow / 依赖 / 安全性 → disabled + reason]
  V -->|真实按钮点击| PC[页面 controller]
  PC --> API[studio-client → AppApi / preload IPC]
  R --> API
  S --> API
  API --> EN[QueueEnqueueService: 主进程再次校验 / 输入归档]
  EN --> SNAP[queue-task-factory: 独立执行快照 + taskId]
  SNAP --> STORE[StateRepository / studio-state]
  STORE --> Q[Queue: waiting → claim → running]
  Q --> RT[QueueRuntimeService: 启动 / profile / 文件与节点校验]
  RT --> G[workflow adapter → ComfyUI API graph]
  G --> OUT[真实输出 / AV / checkpoint]
  OUT --> FX[execution-side-effects + queue-history]
  FX --> H
  FX -->|状态 / 增量事件| C
  S -->|默认值 / claim-time policy| D
  S --> Q
  C --> P[Prompt runtime / preflight / enhancement]
  P -->|回写发起模式的 prompt version| D
```

| 边界 | 负责什么 | 最小代码入口 |
| --- | --- | --- |
| 页面与刷新 | 路由、焦点、输入、播放；状态事件不能无故重建活动控件 | `src/renderer/entry.ts`、`render-coordinator.ts`、`pages/*/coordinator.ts` |
| 草稿 | `imageToVideoDraft`、`videoExtensionDraft`、`imageDraft`；`draft` 仅活动投影 | `src/core/creation-drafts.ts`、`video-draft-normalization.ts`、Create coordinator |
| 能力边界 | 页面用 capability，不读 preload global；Agent 可在真实 renderer 用 `window.studio` | `src/types.ts#AppApi`（符号）、`electron/preload.cts`、`src/renderer/studio-client.ts` |
| 提交 | UI 可提交只是第一关；主进程还验文件/graph/来源，随后复制快照 | `electron/queue-enqueue.ts`、`src/core/queue-task-factory.ts` |
| 执行 | 资源互斥、claim 时策略、取消/重启、输出收集 | `electron/queue-executor.ts`、`queue-worker.ts`、`services/queue-runtime-service.ts` |
| 持久化 | task / asset / version / run / AV 的身份与路径；重启迁移 | `electron/store.ts`、`queue-history.ts`、`services/queue-execution-side-effects.ts` |
| 模型事实 | capability、输入模式、文件、节点和 adapter | `src/core/catalog/`；禁止另写一份版本/权重清单 |

成功通常会将任务移出活动 queue；用 `version.taskId`（旧视频 original 可由 asset.taskId 回溯）查 History。不要等一个永远不会留在 queue 的 completed 项，也不要拿 `history.at(-1)` 当结果。

<a id="create-video"></a>
## 图生视频：选的是模型族，实际模式还由输入决定

```mermaid
flowchart TD
  M[进入图生视频 / 恢复其独立草稿] --> MODEL{所选模型 capability}
  MODEL -->|H3 FL2VA 家族| FR{首帧 / 尾帧}
  FR -->|都无| T[T2VA 文生视频]
  FR -->|仅首帧| I[I2VA]
  FR -->|仅尾帧| L[L2VA]
  FR -->|首尾都有| FL[FL2VA]
  MODEL -->|H3 Ref2VA| REF[R2V Slots: 媒体 / role / note / 引用标签]
  MODEL -->|其他模型| CAP[catalog + adapter 输入契约]
  T & I & L & FL & REF & CAP --> PROMPT[当前模式 prompt + 参数]
  PROMPT --> GATE{UI 入队条件满足?}
  GATE -->|否| FIX[显示原因 → 用户补齐 / 移除不兼容项]
  FIX --> GATE
  GATE -->|是，点击| IPC[enqueue → 文件与工作流复检 → task snapshot]
```

- `h3PromptModeForDraft` 决定提示词模式；`h3WorkflowPathForInput` 决定执行工作流。两个都要核对。FL2VA 清空所有图可退到 T2VA；**R2V 空槽仍是 R2V 缺输入**，不能借此绕开校验。
- R2V 使用 Slots，而非首尾帧面板；图/视频、role、note、标签必须进入 prompt 请求及任务副本。增删/替换参考图也要测，不只测选模型。
- H3 FL2VA 首尾帧与关键帧使用同一组素材槽。普通视图显示首尾，关键帧视图显示全部素材。改时间或删槽后，Picture 随显示顺序连续编号，提示词引用跟随原图片。入队检查缺图、时间越界、同一输出帧冲突和失效的 Picture 引用。增强请求沿用相同图片与时间，采样图使用 H3 原生 Add Guide。队列和历史保留关键帧快照。
- H3 R2V 使用同位置的关键帧开关。开启后，图片卡片的标题行可以填写秒数，留空时保留普通参考用途。入队和增强沿用原 Picture 编号，图中同一个图片节点同时用于 R2V 参考和对应的 Add Guide。
- 新建 Continuum 长视频沿用关键帧卡片，秒数从合并后的成片起点计。入队冻结总时长及素材。应用 H3 节点把绝对帧交给官方 Guide 路由，首组、接缝两侧、尾裁剪与再次打开草稿分别验收。
- FL2VA 普通首尾图分别进入 Continuum 的首尾节点，隐藏的 R2V 槽保持在草稿。R2V INT8／INT4 使用 Continuum 的九个图片参考位，定时图复用对应图片节点，保留 Picture 编号和成片时间。R2V 视频参考使用原生单段入口。
- R2V“跟随输入比例”读取 Picture 1；用竖图/方图核对预览、任务和最终图尺寸，显式比例及 Motion Context 源视频不被参考脸覆盖。FastH3 Omni 对照官方 VSA10/Kitchen 工作流，并以运行日志的 sparse producer 或 dense 回退原因确认实际路径，不能只看八步或节点存在。
- 10Eros-Max v1.0 沿用 R2V 卡片和队列；检查空槽到按钮入队、8／10／12 步快照、LCM / Simple 与独立权重身份。History 续写沿用普通 H3 R2V。
- H3 FaceSwap：设置页手动补齐 UntMods 专用权重 → 普通 INT8 Ref2VA → 添加 FaceSwap 1.0 → Picture 1 参考脸 / Video 1 原片 → 缺脸/缺视频/多原视频可见阻塞 → 补齐后实际按钮入队 → 有序参考及 LoRA 冻结 → 原生 R2V 执行/History。触发词自动去重，提示词增强保留身份与表演来源分工；不自动选八步加速，不以旧续写入口代替原片编辑。权重/真实生成证据见 [FaceSwap TASK](../tasks/2026-10-20-face-swap-lora/TASK.md)。
- UI 阻塞由 `buildVideoCreatePageViewModel` / `videoEnqueueBlockReason` 投影到 `#enqueue.disabled`、`data-enqueue-block-reason` 和反馈文字；输入时 coordinator 的 `syncVideoEnqueueUi` 也要更新。单测某个 validator 不证明按钮会恢复。
- H3原生模式将时长锁在15.1秒；必须显式选择原生解锁后才能输入更长时长。解锁后严格>15.1时显示三语言警告tooltip，15.1不显示。悬停/键盘展开和增量显隐保持输入焦点，警告本身不阻塞入队；缺输入、依赖与资源条件仍独立检查。
- 模型切换是异步的（获取 bundled workflow）；要测快速切换和返回另一 Create 模式，避免旧返回值覆盖新草稿。
- Pi-H3 在 FL2VA 组显示一个条目。原生模式检测 DWD adapter，多段模式检测官方 VAE 版 adapter。当前模式只装一档时选中该档，缺档不可选。补齐并重新扫描后可选择两档。多段任务经 Full Run 传递音画 latent，由 Continuum 拼接，快照保留 Pi-H3 档位、Euler 和 pi-Flow 调度。
- 跨型号核对：FL2VA INT4 可用时间轴关键帧和 Full Run，Q3 Full Run 必须使用两个 H3 GGUF loader，Omni 与 10Eros-Max Full Run 保留各自 VSA 和采样。Pi-H3 普通 LoRA 在官方 adapter 之前加载。Pi-H3／Q3 边界帧 Extend 使用各自生成图。

| 用户选项 | 影响链 | 最小反例 |
| --- | --- | --- |
| 保存 AV | UI 新提交为 all/none；`h3-latent-save.ts` 保留旧 joint-av/motion-context 兼容；影响未来原生 Extend/Upscale 资格 | 关闭保存仍能普通生成；History 不得声称原生 AV 可用 |
| Spectrum | `video-policy` + 安装/运行节点 + snapshot → graph patch；不是全局开关 | 已选但节点缺失时给出原因；补齐后可入队；Motion Context 禁用 |
| LoRA / Turbo | 所选模型/输入模式/组合 → 步数和 sampler 契约 → 文件及 graph 校验 | 切模型遗留不兼容 LoRA；仅把步数改成 4 不等于 Turbo |
| 分辨率 / 时长 / ratio | native spatial/frame budget → UI 和 queue safety → adapter geometry | 极限值和切模型后归一化；不能只测试默认 5 秒 |
| FPS / 插帧 | 模型原生 FPS 与交付 FPS 分离；H3 有自身归一化策略 | UI 显示与最终 frame count 不一致 |
| H3 Create 1080p | 符合资格的 FL2VA Base + JointAV → 720p first pass → learned latent second sampling | 不是直接 1080p 采样，也不是 History Upscale；只最终结果进 History |

修改入口：Create `view-model.ts` / `page.ts` / `page-controller.ts` / `coordinator.ts` → `video-policy.ts` / `workflow.ts` → `queue-enqueue.ts` / `queue-task-factory.ts`。新增模型从 catalog capability 起步，别在多个页面复制模型 ID 分支。

<a id="prompt"></a>
## 提示词：上下文决定请求，运行时决定能否执行

- DeepSeek / Strata：原模型选择器 → 对应家族目录与下载指南 → 独立引擎就绪（原 Strata 更新入口补装）→ 固定八项源文件校验 → 官方 DeepSeek pack → 同一认证服务与增强按钮。缺 Engram 或引擎不能误报可推理；不使用 Qwen 控制向量、PLE 或 MTP 参数。32K、采样及缓存准入按 DeepSeek 分支处理，Qwen 保留。补齐文件恢复、合成完整准备与真实大模型输出分层记录。

- Strata uncensored：提示词设置为关闭／自带ESP／社区sergqwer三选一，保存／切页／重启保留；旧true迁移自带，其他后端不使用，不支持的Strata项禁用。当前请求冻结，下一次增强显式发送true／false；首次启用或向量身份切换重载但不重做大权重校验，关闭与同一已加载向量可保留模型。更新Strata时事务准备固定小文件，独立工具共用安装资产、独立保存选择。分别验证mode/hash、当次引擎对应作用层确认与完成日志；缺件／坏hash／错误身份不静默回退、不写回部分结果。源文件／协议模拟通过不等于实际IQ3图文效果通过。

```mermaid
flowchart TD
  B[点击增强] --> BUSY{Prompt/queue 占用或边界无效?}
  BUSY -->|是| BLOCK[禁用 / 取消 / 解释原因]
  BUSY -->|否| TEXT{用户有文本?}
  TEXT -->|无| MEDIA{图片 / R2V 媒体 / 有效视频边界?}
  MEDIA -->|无| STOP[不调用模型，提示补输入]
  MEDIA -->|有| AUTO[reference-auto + auto seed + 视觉上下文]
  TEXT -->|有| INTENT[保留用户文本 + 选定 preset]
  INTENT -->|标注修订 preset| REV[targeted-revision / 验证修订标记]
  AUTO & INTENT & REV --> REQ[EnhanceRequest: origin / mode / refs / duration / LoRA / boundary]
  REQ --> PF[preflight → Prompt 模型与 GPU 资源检查]
  PF --> MODEL[Prompt runtime / Provider / Pack]
  MODEL --> RAW[详细预设：结构检查 / 长度仅作建议]
  RAW --> NORMALIZE[恢复格式与精确内容锁]
  NORMALIZE --> RESULT[新 prompt version 写回发起模式 / 短稿附警告]
  RESULT --> REVIEW[用户审阅 / 编辑 / 撤销 / 入队]
```

- “有图片没文字”和“有用户指令”要分别抓取实际请求；前者 `promptStrategy=reference-auto`，后者不会静默替换成自动随机创意。请求正确不能证明生成文本忠实，真实样例另做语义检查。
- Strata首次增强：离线检查 → CPU校验/pack（现有提示与日志显示步骤/百分比，Strata PID可为空，不等同GPU加载）→ 健康的自有listener → 官方API Monitor只读窗口 → GPU加载/请求状态/详情/速度；临时密钥不进入renderer。网页首开失败按当前服务密钥最多3次、至少2秒间隔重试；关闭窗口不卸载且同一会话不反复弹出，停止模型/后端后关闭、下一次启动可重开。验证正常只读GET、错误/断线、取消/停止，以及恶意POST/配置/外连均被拒绝；监视流量不得创建新的推理或绕过队列互斥。
- Qwen MTMD 精简 logits 的修复不改变图片/输入/输出预算；用同权重同图对照原文、首token与decode，并确认旧视觉handler不受影响。共享 llama-cpp-python 升级须验证 Prompt Writer 的架构/诊断版本检查、Gemma实际增强与释放；不能只以导入成功代替两条真实按钮路径，不启用尚未验证的MTP。
- H3 模式按实际输入求得；普通 FL2VA/boundary/Continuum Extend 均是 I2VA 边界条件，不能因 UI 没首帧槽当作 T2VA；Motion Context 是 R2V。
- 长视频 Create：确认布局后可手写分段，或使用「分配情节」并逐段编辑。各段有内容后可直接入队，也可选择预设做整片扩写。有分段稿时，整片扩写串行生成并逐段校验、写回，取消或后续失败时保留已完成版本，可切换到分段模式重写单段。锁定会保护段落免受编辑和扩写，锁定段也能入队。History 以 `---` 显示实际采样段落和已保存的版本。
- 关键帧模式的长视频规划和扩写由本机 Strata 接收有效图片与成片时间、段内时间。验收空槽忽略、时间排序后 Picture 编号绑定、多图内容抵达模型请求及错误的后端选择被拦截。
- Extend 的 `extensionSource` 含视频与裁剪边界，服务负责提取视觉上下文。Continuum 不伪造 R2V reference 标签，还带 previous chunk 信息。
- Prompt 模型选择与生成模型选择独立。`promptModelId` 选择本地后端：现有模型路由 ComfyUI，Strata catalog ID 路由应用管理的独立服务；旧 LM Studio/runtime 字段不参与路由。27B 的显存确认/CPU 单次回退按原契约，Strata 不自动回退 CPU。首次 Strata 准备/加载也复用原方形停止按钮；扫描文件完整只开放选择，不写成运行验证通过。
- Strata UD-Q4_K_XL：模型卡四分片→共享模型命名目录→原版projector/MTP原地复用→固定hash与`--compat-bf16`离线pack/独立receipt→按Q4专家体量选择完整或显式预算驻留→原提示词按钮/独立Agent启动。缺片阻塞、补齐恢复、切换模型重新发现pack；H3仍32K，Agent长context计host KV。关闭/自带ESP/社区sergqwer三模式均可选，仍验证当次引擎作用层与逐请求应用，不把控制向量加载当去拒答效果。无权重阶段只验卡片/配置/合成按钮链，真实图文、Agent、性能与峰值留待实测。
- Qwen4 加速：现有模型卡提供可选 DFlash2 pack 和 MTP GGUF。提示词设置显示扫描可用的方式，默认 DFlash2 优先，两项均缺失时显示关闭，手动关闭独立保存。校验文件后启动会话，DFlash2 直接读取，MTP 首次生成独立缓存。变更方式或文件使下一请求重新选择，继续复用主 pack。文件扫描、会话参数和实测速率分别验收。
- 异步回写使用请求的 `origin`；切换到图片编辑或 Extend 后，旧请求只能更新原草稿。失败不破坏原 prompt，取消不是错误成功。
- Strata已加载后的请求取消：原增强取消按钮 → 断开当次HTTP流 → 官方客户端断连取消 → 后台in_flight归零且健康/loaded确认 → 原稿不保存部分输出、模型/PID保留 → 修改后下一次增强复用。未知状态或尚在计算结束中保持取消等待；显式模型停止/队列交接/退出仍终止服务，准备/加载尚未完成的取消仍清理。协议脚本引擎通过不能当神经计算取消延迟已验。
- Strata完整H3增强统一调用一个编译器，不再按模式分流旧平铺模板：T2VA/I2VA/FL2VA/L2VA/R2V及三条Extend共用契约/控制/自动预算；仅参考角色、首尾对齐、续接时间轴有差异。批注仍为局部替换，图片编辑仍用自己的Pack。最终HTTP回归同时检查FL2VA双图顺序和所有路径思考/预算，不能用“参数写得一样”代替入口复用。
- Strata先以官方tokenizer核对完整输入、图片与所选thinking模板，再加载GPU；超限失败无新版本且不截断资料。提示词设置在uncensored旁提供思考强度关闭/低/中/高，默认中；官方high是xhigh别名，不伪造第五档。保存后下一增强/纠正请求快照生效，不改变正在运行的请求、准备身份或重载驻留模型；隐藏时保留，旧/损坏状态归一到中。开启仍用自动思考分配（reasoning_budget_tokens=0，官方answer_room预留正文），关闭显式enable_thinking=false并用非思考采样；两者仍用32K自动输出预算。思考不写回正文，实际计数更新进度，日志区分请求强度与实际思考量。图片/批注保留各自契约。Extend只用所选终点最后可见帧，不重复采样源视频；额外视频参考保留编号/静音采样。边界/Motion Context/Continuum分别保留I2VA/R2V/T2VA执行字段；当前独立Agent/其他后端不由本设置控制。按原按钮取消，请求正确不等于实际质量/延迟已验。
- Strata模型卡的MTP配套文件沿用组件信息弹窗和共享模型根手动下载；扫描不下载/哈希/加载。完整本地文件经固定hash→官方CPU转换→中文词表→原按钮加载；补齐MTP会使旧驻留下次请求重建，完整主pack不重准备。无MTP保留基础模式；明确允许官方文件回读时，完整驻留目标不足不单独阻止native IQ启动，仍检查启动RAM、commit和显存，并从本次引擎日志确认实际模式；可能降速。未允许回读仍拒绝，不把配置/mock通过当真实性能验收。
- Strata完整tokenizer预检→释放ComfyUI→按当前RAM/Windows提交余量/显存选择会话驻留策略→加载前复检→加载与推理低资源监测。资源不足/未知从原按钮明确失败且不写版本，不修改分页文件、不截断输入；充分资源可选完整arena，已驻留的暖请求不按剩余RAM重新选型或反复重载。会话配置不改变基础pack完成记录，停止删除自有会话文件。MTP解析器在软件安装阶段固定源码获取，增强时离线检查，不隐式联网补依赖。
- Strata host资源预警：native IQ允许文件回读时只沿用配置的6GiB RAM/commit启动预留，不以完整驻留或固定42GiB提交估计阻塞；RAM充足但commit不够arena仍可选resident。H3/Agent在所有阶段RAM<3GiB或commit<6GiB只记预警/恢复，不按单次低值/30秒缓存波动杀模型；仅新鲜完整样本连续10秒commit<512MiB才作host紧急停止，缺样/恢复/采样间隔>5秒重置。显存/遥测失效保护及Q4独立预算保留。验证40RAM/23commit加载、持续低RAM长流和同PID连续请求；合成低值不冒充硬件峰值证据。
- 此Strata分层详细扩写路径缺少原稿明确数字时间点时，仅允许一次保留完整上下文的有界思考纠正，每次仍检查32K/输出预算；再次失败不写回、不循环。时间数字存在不等于事件/角色/否定语义正确，仍需人工审阅。对白恢复限定主时间线，音场同句描述不抢占正文台词。
- 影视细节扩写的词数参考与有效正文短于原稿仅作警告，允许从实际增强按钮创建新版本、查看和编辑结果；简单画面不强制凑词数，也不因此自动补写。可见警告按返回正文计算，独立于 prompt 文本；重复填充、格式标签不增加覆盖长度。缺失、空或重复主时间线仍拒绝，不使用通用原稿关键词覆盖率拦截；结构/长度不代表语义完整或没有跑题。精确对白/可见文字处理、明确数字时间点检查、截断、资源及后端时长限制保持各自原范围，真正失败仍无新版本；精简和批注修订不套用详细扩写长度参考。

入口：`prompt-controller.ts` / `helpers.ts` → `src/core/prompts/` → `electron/services/prompt-application-service.ts` / `prompt-runtime-manager.ts` / `prompt-extension-media.ts`。不要只改 Pack 文本而漏掉请求字段或 runtime。

<a id="extend"></a>
<a id="h3-compatibility"></a>

## H3 视频模型与 LoRA 兼容性

入口为 `npm.cmd run harness:app -- guide h3-compatibility`。按新增项选择对应 FL2VA 或 Ref2VA INT8 做首轮验收，再用当前 catalog 核对同变种的其他精度和衍生模型。

| 新增项 | 要补查的现有功能 |
| --- | --- |
| H3 LoRA | 同变种模型的选择、文件就绪、有效输入模式和工作流加载。涉及加速、输出头或专用素材时，按上游合同核对采样和节点接线。 |
| H3 视频模型 | 现有 LoRA、参考素材与时间轴关键帧、Continuum Full Run 和各条 Extend。核对加载器、采样配方、队列快照，以及 History 是否具备继续资格。 |

优先补齐可共享的路径。上游明确限制、已证实的不兼容、缺权重和项目待接线分别记录。用 focused 命令检查静态覆盖，按任务核对真实依赖、按钮入队与成片证据。能够构图或入队的组合仍需实际出片来验证权重和节点行为。

## Extend：三条路线与 Continuum 内部分支

```mermaid
flowchart TD
  SRC[选择视频 / History 指定版本] --> D[selectDraftVideo: 元数据 + 来源身份 + 草稿]
  D --> MODEL{Extend 模型}
  MODEL -->|FL2VA fallback| B[裁剪边界帧 → I2VA → 拼接]
  MODEL -->|Ref2VA Motion Context| M[源视频固定 Slot 1 + 附加 Slots]
  M --> LAT{提供保存 latent?}
  LAT -->|无| VIDEO[源视频编码上下文]
  LAT -->|有| CHECK[inspect source: latent / 尺寸 / 完整尾边界]
  MODEL -->|Continuum| C{source mode}
  C -->|bootstrap| AV[配对 MP4 + JointAV payload/manifest]
  C -->|managed| PREFIX{已有 accepted Run 前缀?}
  C -->|已完成group Run| GROUP[LongVideoRunSource: 原profile + 当前head + 完整prefix文件]
  GROUP --> FUTURE[保持共同段长与原seed，只编译未来页]
  FUTURE --> GROUPQ[独立group enqueue与首个POST前复核]
  GROUPQ --> GUARD
  PREFIX -->|是| SEQ[sequence + canonical head + chunks / run storage]
  PREFIX -->|否| BLOCK[阻止入队并显示原因]
  AV & SEQ --> INSPECT[inspectVideoExtensionSource: checking / missing / invalid / available]
  INSPECT --> READY{available?}
  READY -->|否| BLOCK
  READY -->|是| GATE[Prompt + 时长 + 依赖 + source preflight]
  BLOCK -->|改用普通接续| M
  VIDEO & CHECK & B --> GATE
  GATE --> Q[enqueueExtension → immutable source/version snapshot]
  Q --> RUNMODE{managed Run?}
  RUNMODE -->|否| EXEC[生成 → AV/receipt/checkpoint → seam/输出 → History]
  RUNMODE -->|是| GUARD
  EXEC --> SRC
  SEQ -.冻结 head / accepted.-> GUARD{官方 Run 锁内：绑定 head 与完整前缀可复用?}
  GUARD -->|否| SAFEFAIL[写 manifest 前拒绝；原 head / accepted 文件保留]
  GUARD -->|是| EXEC
  EXEC -->|receipt拒绝| FAIL[失败：核对磁盘Run head与原资产；不能假设未变化]
```

| 路线 | UI / 输入 | 关键限制与验收 |
| --- | --- | --- |
| FL2VA 边界续接 | 视频、trim、prompt；保留 fallback | 新标准任务新增段至30秒，完整预算736帧，旧快照按原policy；抽取准确边界，不宣称有运动 latent 连续性 |
| Motion Context | 源 Slot 1 不可删除/改类型，额外图片/视频 Slots；独立 latent 面板 | 新标准任务新增段至30秒，含上下文实际预算770帧；Spectrum 关闭；无 latent 可以视频上下文；有 latent 必须来源检查，结束 trim 对齐源尾部 |
| Continuum bootstrap | 配对 AV 文件与状态面板；使用整个源尾边界 | 文件名非空不代表可用；payload/manifest/几何等预检失败须阻塞且可恢复 |
| Continuum managed | 已接受序列/chunk/依赖状态；延续或重生成当前片段 | 必须有 acceptedChunks > 0；没有前缀不能新建 Run 冒充续写。另需原始首帧来源、当前 canonical head 与 run 文件一致；timeline prompt、强制 AV 保存和 duration 按生产校验 |
| Continuum group Run | 已完成group History版本→Continue→Extend未来页 | 独立LongVideoRunSource；原profile/seed/段长和prefix不变，head/全部payload入队及POST前检查；真实按钮通过，额外组GPU待验 |

旧AV/Sequence模式由 `h3ContinuumModeForSource` 判定：已有accepted chunks优先managed；显式bootstrap或配对artifact走bootstrap。新group Run通过独立`LongVideoRunSource`及选中History版本资格进入，不解释成旧AV/Sequence。不是单凭“选了Continuum”就能知道路线。

H3原生/解锁保留15.1/30秒采样窗口及各路线的前缀扣除/网格对齐，不能靠数字输入自动解锁，Motion Context隐藏Continuum多段。group Run保留原段长和完整source区间；Draft/Queue时长是新增秒数，最终媒体必须覆盖完整Run。全局创作意图/每段共享约束显式区分，分页不是切镜；分组模式隐藏独立AV导出开关，必需Run Storage仍保存。Create已实际通过三组15秒/组后恢复/单History播放。已有group Run的Continue→Extend、详稿恢复、旧head拒收恢复和真实按钮通过；Queue单卡可浏览冻结的整片/全局/未来段并复制当前页，实际段号继承Run偏移。Strata单图多段写作已接独立导演提示词库，整片因果规划→逐段校验并采用→下一段读取已完成的交接；保留自动/半自动、锁定与取消，推荐资源不作最低准入。完整60秒以上的实际故事/媒体质量由当前长视频TASK单独验收；旧Extend额外组及完整P2未完成边界仍保留。`probe-long-video-queue.mjs <fixture> prepare|pause|resume --port <port>`验证Create；`probe-long-video-extend.mjs <fixture> prepare|finish --port <port>`复用已完成的物理隔离Run验证新增段；`probe-long-video-queue-pages.mjs <fixture> --port <port>`只读验证现有Queue分页。prepare不采样，执行步骤仅在归属明确和GPU空闲时运行，不自动重提不明任务。测试入口见`harness:app -- guide extend`。

**路由不等于入队资格**。旧managed的`history-artifact-service.ts`检查仍拒绝无sequence/acceptedChunks=0，bootstrap AV不自动变成managed prefix；不能构造空sequence或模式开关绕过。新group Create是独立new-run入口；已有group Run必须通过其独立完整receipt/profile/head/文件检查，不能把旧AV或不完整前缀当作它。合成端口/单测不代替真实生成。

真实边界探针：从新的 `--asset-source-state` 隔离副本运行 `probe-managed-entry-smoke.mjs <fixture-dir> --port <port> --output <report.json>`。AppApi 仅准备无前缀的 managed 输入；缺视频→补视频仍因无前缀阻止→真实键盘改选 Motion Context→真实鼠标入队。报告的 task 是 **Motion Context**，没有 managed/GPU 成功结论。完整 managed 验收需要真实 accepted sequence、receipt、run 文件及原始来源的完整物理副本。新版检查实际 manifest v6/hash/resume_safe 与所选 head，旧 v5 Run 保留只读、不能直接作为 v6 前缀。独立 Native AV 仍走兼容模式。

2026-10-08当前环境正向证据：真实managed首段API夹具提供accepted=1，随后History实际Continue/空prompt恢复/鼠标入队与Queue Start完成1→2；8秒成片播放/重启、owner/alias/registry保护核对通过。该首段不是UI入口证明。新增前置保护后，真实按钮2→3产生12秒成片，receipt reused2/generated1/freshFallback=false；旧3段Run的Sol-Attn/Core VAE契约不兼容在写manifest前被拒绝，原head和文件不变。`comfy-ui.ts`把冻结前缀/head附在下游receipt；`managed_prefix_guard.py`定位实际注册的官方sampler命名空间，在其Run锁内拦截只读前缀检查，不改变采样节点/身份或放宽hash。保护只覆盖该前置拒绝，不承诺任意后续失败/崩溃自动回滚。正向审计见 `managed-history-audit.mjs` 和同一TASK最新增量。

入队前检查至少包括：真实视频与有效时长、trim、prompt、支持 extension 的工作流、frame/geometry 安全性、相关节点、所有参考槽、source inspection。inspect 依赖包括视频/latent/AV 路径、来源 version 和目标 geometry；修改源或分辨率后旧 available 结果必须失效。异步旧检查不得解除新草稿的阻塞。

入口：Create coordinator 的 `selectDraftVideo` / `refreshExtensionSource` → `video-extension-controller.ts` → `history-artifact-service.ts` 来源资格及 `extension-media.ts` / `h3-continuum-asset-registry.ts` → `queue-enqueue.ts` → `workflow.ts` / `h3-av-*` / executor。

<a id="history"></a>
## History 是下一条流程的起点

```mermaid
flowchart TD
  H[历史资产 / 指定版本详情] --> EDIT[重新编辑: 恢复参数与 prompt]
  EDIT --> CREATE[对应 Create 草稿]
  H --> EXT[Extend: 新 seed / prompt，保留 sourceAssetId/versionId]
  EXT --> ROUTE{版本具有什么数据?}
  ROUTE -->|Continuum sequence| MAN[managed: Continue / Next]
  ROUTE -->|可用配对 JointAV| BOOT[Continuum bootstrap]
  ROUTE -->|R2V canonical AV / Motion latent| MC[Motion Context]
  ROUTE -->|普通视频| DEF[默认 Extend 模型 / 保留 fallback]
  MAN --> REVIEW{用户动作}
  REVIEW --> NEXT[Continue / Next]
  REVIEW --> REGEN[Regenerate Current]
  REVIEW --> BRANCH[Continue From Here: take/group/revision]
  H --> UP[Upscale: 选定版本 → 对话框]
  H --> BACK[返回父列表 / 时间线，保持导航上下文]
```

- `editHistoryAsset` 与 `continueHistoryVersion` 是不同动作：前者恢复编辑信息，后者建立新的延续输入；不要共享“复制所有字段”的捷径。
- R2V 原生 AV 的资格优先按其真实 source 类型判定；不要把所有 `.safetensors` 都送进 Continuum。
- Continuum 的“从这里继续”保留指定 canonical head/take 来源；“重生成当前”不是追加下一片段。验收需 A→B→C、从旧版本分支、失败/重试、重启后再次操作。
- 播放、封面、元数据与实际媒体路径是独立证据；标签更新不能重建播放器；文件缺失不能保留虚假的可续写资格。

入口：`pages/history/actions.ts` 决定回流参数；`actions-controller.ts` 绑定按钮；`navigation-controller.ts` 维护详情返回；`queue-history.ts` 和 side-effects 提交结果身份。邻接测试由 `guide history` 提供，播放与返回路径仍要实际 DOM 验证。

<a id="assets"></a>
## 资产保存、检查、转移与删除

见 [资产生命周期地图](ASSET_LIFECYCLE.md)：一条任务的媒体/参数/AV 保存清单、userData/输出/输入库/缓存分工、图片素材库检查与视频目录迁移的区别，以及共享引用/单版本/辅助删除边界。运行 `harness:app -- guide assets` 定位最小代码和测试；不要把 History 卡片、MP4、AV owner 当成同一个可删除对象。

<a id="library-storage"></a>
首次迁移/耗时打开时，在主界面前显示只读启动小窗；计数来自实际记录写入/读回，完成自动交接，进度故障不影响存储。用 `node scripts/harness/library-startup-progress-smoke.mjs` 验证可见进度、中断保留原件、重启完整恢复及窗口关闭。

资料库路线（`guide library-storage`）：旧 AppData 业务文件 → Documents/Data 双份校验复制与恢复标记 → 正常资料库加载 → 事务更新素材路径 → 校验后清理旧业务文件 → History/Settings 原有入口 → 已提交变更后台发布 → Drive 乱序校验 → NAS 本地 SQLite → 只读浏览。未迁移 state 仍先建立 Documents 分作品候选、独立读回并原子切换定位；已有 Library 位置与 ID 保留。位置冲突/缺库/写失败必须保留原件且可恢复，不落空库；作品/任务 ID 及队列内容保留，辅助素材路径更新，Electron 自身缓存不迁移。操作与异常路径见[资料库/NAS 手册](LIBRARY_STORAGE_AND_NAS.md)，隔离 UI 复现用 `node scripts/harness/library-storage-smoke.mjs --migrate-user-data`（不加参数复用原 Library 测试），NAS v2 用 `node Tools/NasBrowser/smoke.mjs --v2`。

保存位置变更：历史数据/视频/图片路径 → 保存 → 新旧位置确认（可取消）→ 实际移动与校验进度 → 持久提交路径 → 源文件移走后完成。视频和图片不得越出当前 ComfyUI output，选择器及后端都检查；运行队列阻止迁移。无确认不能仅改路径；失败/中断从日志恢复，保留作品、版本、草稿与队列身份。独立输入归档与 Run/AV/Motion 不被当作普通输出误搬。

<a id="upscale"></a>
## Upscale：结果驱动的独立任务

```mermaid
flowchart TD
  V[History 成功视频版本] --> D[Upscale 对话框: 固定 asset/version]
  D --> P{当前 provider}
  P --> H3[H3 native: AV 资格 / latent 二次采样]
  P --> SEED[SeedVR2: 像素视频 / 目标尺寸 / 分段策略]
    P --> REF[H3 Refiner: 普通视频 / 1080至4K / 完整时长]
  P --> TESS[Tessera: 可选Qwen首帧 → 卸载 → H3加载 → 分块精修]
  TESS --> Q
  SEED --> SWITCH{provider 切换}
  SWITCH --> CLASSIC[普通 SeedVR2: 显存策略选择]
  SWITCH --> NATIVE[原生 INT8: 节点固定低显存分批]
  P --> OTHER[其他当前可选 provider: 专用参数与依赖]
    H3 & CLASSIC & NATIVE & OTHER & REF --> Q[enqueueUpscale → source identity + options snapshot]
  Q --> GPU[同一重 GPU 队列]
  GPU --> SEG[必要时逐段 checkpoint → 合并 → 清理中间段]
  SEG --> VER[同一资产的新 version，保留 lineage]
  VER --> PLAY[播放 / 比较 / 返回 / 下一次派生]
  Q -->|源视频缺失| REJECT[明确错误；不创建任务]
  REJECT --> RESTORE[恢复源文件后重新点击入队]
  RESTORE --> Q
  PLAY --> RESTART[重启：同一 asset / 新 version / 原版本和文件保留]
```

当前 provider 的可选性以 catalog、环境扫描和对话框为准；旧 DLSS5/AetherScale 持久化兼容代码存在不表示重新启用旧实验。不要从源文件数量推断产品入口。

H3 native 需要对应 AV/模型/尺寸资格；SeedVR2 的原生 INT8 分段路线先依据主机 RAM、目标像素和策略规划外层切段，再由 native 节点处理显存内部 chunks。恢复时复用已持久化计划和有效片段，不因空闲内存变化重切。对话框切换 provider 后检查 stale 字段、提交按钮与具体 `UpscaleRequest`。

失败、取消或等待的 Tessera／H3 Refiner 任务可从 Queue 编辑并切换方案，Tessera 的 Qwen 首帧增强也可修改。保存重建配方、清除旧执行错误并恢复等待；原任务ID、源视频与种子保留，运行中的任务不可改动。验收包含缺组件阻塞 → 选择已就绪方案 → 实际点击重新加入队列 → 同ID恢复等待；该恢复操作不等于 GPU 出片成功。

Tessera／Refiner 在提交时读取执行 GPU 的 VRAM 和后端可用 RAM，选择空间块／时间窗；本地启动另按可用 RAM 选择双流锁页或单流不锁页。遥测未知沿用原尺寸，压力只调整执行预算、不拦截入队或裁短视频。验收覆盖 24GB 余量充足、显存／内存占用、未知遥测及切回其他方案；完整出片和速度仍需独立实跑。

入口：History `openUpscaleDialog` → `shell/secondary-dialogs.ts` / `upscale-controller.ts` → `src/core/upscale.ts` / `seedvr2-native.ts` → `queue-enqueue.ts` / executor / side-effects。

真实最小验收见 [Upscale 操作配方](../AGENT_ELECTRON_API_RUNBOOK.md#upscale-smoke)：原生 INT8 的 39 帧/480p→720p 已验证缺文件拒绝、恢复入队、GPU、派生版本播放及重启。UI 可见启用按钮不保证源文件此刻还存在，最终入队仍检查文件。这里只覆盖一次短片；普通 SeedVR2 为控件切换证据，H3 原生、其他 provider、长片分段中断恢复未实跑。后台窗口应在同一聚焦 CDP 会话中等待弹窗挂载，不在点击后立即断开并判断入口失效。

<a id="settings-runtime"></a>
## Settings：哪个时刻影响哪一层

模型库分支：路径→＋新增空行/移除非首行/拖动排序→保存→多根离线扫描（相对分类路径、实际命中位置）→组件打开真实文件；第一行即默认且不可删除；空目录无效不参与扫描；所有图标提供hover提示，标题下无解释段落。排序进入本地ComfyUI额外路径配置、Strata查找与新任务冻结快照；当前运行任务不随设置变化，下一任务按自己的快照检查/切换服务。隔离验证至少覆盖两个库重复文件、跨库组件、失效库、移除不删文件、保存/重启保留与实际按钮路径；目录型模型/分片保持自身布局要求。真实推理及远端路径兼容单独验收。

缓存清理分支：设置→路径→刷新大小／清理缓存→现有typed cache IPC→浏览器／临时目录与受管理旧软件统一统计→安装互斥＋禁止模型交接的资源租约→重新核对当前安装、receipt、真实路径及用户数据→删除可重建旧软件→复扫、原进度与部分失败原因。活跃Agent/Strata跳过而不卸载；当前版本、共享模型、配置／媒体／会话与未知归属保留。隔离真实按钮验证必须隔离APPDATA／LOCALAPPDATA／TEMP与Comfy根，不能为了测试清理用户真实缓存；断言预期旧文件消失、保护文件和state不变，检查无新增任务／模型请求并收尾测试进程。

Strata更新下载恢复：用户点击更新→固定资产缓存/旧半包来源核对→按实际字节Range续传；断线只在有限预算内重试，取消保留半包且不再请求，具体错误进入原安装日志。再次点击跨新staging复用同一资产缓存；完成后仍按固定size/hash→解压→独立venv→发布记录。校验失败的包删除、不发布；失败恢复旧软件并清理新暂存，成功后清理旧软件、可核对历史暂存和下载包，始终保护共享模型。真实本地curl中断/续传、Range拒绝、取消与隔离安装事务分别记录，不把这些证据称为GitHub实际更新成功。

Strata版本分支：本机受信安装记录 / catalog推荐 / 官方release最新查询 → 共用节点版本行；当前旧版显示更新，未装显示安装，同推荐显示重装。实际下载只由用户点击触发；更新目标统一为`strata/runtime`，主应用和独立Agent共享解析，旧managed路径迁移但显式手动目录不切换；完成验证后旧软件清理，不长期并存版本。旧缓存仍绑定实际软件revision，不把提高推荐号当成运行已验证；最新查询失败显示未知，不用推荐值冒充。版本选择/隔离安装证据与真实引擎安装/推理证据分开报告。

Strata 卸载分支：应用管理安装 → 既有三角菜单“卸载” → 默认聚焦取消的应用确认弹窗 → typed `uninstallStrata` → 后台核对当前管理路径/安装记录/模型根隔离/操作忙碌 → 删除当前软件目录 → 日志/离线复扫 → 无三角的未安装卡片。取消不调用卸载；文件归属改变时拒绝并保留错误及复扫后的状态，用户可取消或恢复后重试。共享模型、独立数据与旧备份保留，不修改设置、queue/History、ComfyUI Python，不启动或重启 ComfyUI。手动目录仅保留原有打开位置功能，不授予删除权限。

安装取消分支：排队节点 → 主按钮“移出队列” → renderer 安装队列移除，验证该项没有安装 started 记录；执行中的节点/软件 → “取消安装” → typed `cancelDependencyInstall` → 当前安装事务信号 → 自有子进程树退出 → 恢复/日志 → 离线复扫/解除占用。等待项和生成队列不变；取消当前节点后下一项仍可继续，已成功项保留批次末尾重启。检查“正在取消…”禁用重复点击、不把取消显示为错误，取消后可重试。用隔离节点/软件目录验证，禁止中止用户或其他任务的进程；共享 Python 包的部分更改与目录事务恢复分开报告。

Strata 安装进度分支：实际点击安装 → 卡片内立即显示进度条 → typed 依赖日志事件携带当前阶段/实际下载字节 → 局部更新进度区域。下载显示百分比与大小，其余阶段动态条；百分比仅为下载，不估算整个安装。收起日志仍可见，切换页签保留步骤，不重挂输入/移动焦点；取消反馈优先，取消/失败收尾后隐藏。实际 UI 与本地真实 curl 字节采样分别验证，不冒充完整安装或推理证据。

节点/依赖（含 Strata）共用安装主按钮与三角菜单；未安装项不显示三角或位置操作。已安装项的“打开位置” → 既有 `showItemInFolder` → 只读核对实际目录/文件 → Explorer 定位。下拉菜单使用实色背景、单行短标签，收起时整体隐藏；未知位置不显示位置操作。自定义节点与 Strata 定位安装目录，llama-cpp-python 定位所选 Python 实际扫描出的 `llama_cpp` 包目录（不是解释器）；H3 加速依赖仍定位共享解释器环境。普通导入失败但包文件存在时仍可定位，旧扫描/未知包目录不回退 python.exe，卸载保留；已移动/删除或打开失败提示重新扫描。此动作不安装、不创建目录、不改 queue/History，不受 GPU 运行门槛影响；卸载仅保留原有可卸载项。

Strata 准备分支：节点与依赖 → 一键安装/重装 → typed `installStrata` → 固定软件/独立 venv → 安装日志 → 离线复扫。失败保留日志并恢复按钮，手动目录拒绝覆盖；模型卡 → 用户下载 → 大小/头检查。此分支不经过 Prompt lease、queue 或 GPU，不把软件安装当成推理可用。参数折叠，模型与所选 ComfyUI 共用模型根目录下的 `LLM/Qwen3.8-Flash-Next-GSQ-RCO-GGUF`，软件安装目录独立。同一共享根下旧 `LLM/strata` 文件仍原地兼容扫描，新目录优先，下载指引始终指向新目录。更换模型根/所选 ComfyUI 后旧扫描证据失效；首次未配置根时，下载指引可经现有扫描取得发现的共享路径。旧下载记录只在共享根未知时回退，不新增目录设置、不搬文件。模型卡客观描述模型与量化，状态单独显示。

```mermaid
flowchart LR
  S[保存 Settings] --> DEFAULT[新草稿默认模型/偏好]
  S --> PROMPT[下一次 Prompt 模型 preflight/启动]
  PROMPT --> LEASE[请求比较驻留租约；模型不同则释放旧租约并切换]
  S --> ENV[选定 core + data + Python 的文件扫描]
  ENV --> START[AppApi.startLocalService]
  START --> SCHEMA[object_info 注册节点与输入契约]
  S --> WAITING[保存四项 H3 加速设置时立即更新 waiting 策略]
  WAITING --> CLAIM[claim 时解析执行策略]
  CLAIM --> FIXED[running task 固定策略]
  SCHEMA --> GRAPH[工作流构图/提交校验]
  GRAPH --> MEDIA[实际生成 + 输出读取]
```

| 设置/状态 | 生效时机 | 必查相邻行为 |
| --- | --- | --- |
| 默认视频/Extend/图片模型 | 新建/缺失模式草稿默认；已有模式快照需恢复 | 模式切换保留已有草稿，清空按当前策略；默认视频模型保存及合法草稿重启保护已有真实 Harness |
| Prompt 模型、Pack、auto seed | 下一次增强/启动读取保存的设置，受 runtime lease 与资源仲裁；当前 provider 固定为 ComfyUI | `request.modelId` 是生成模型；日志 `promptModelId`/`promptBackend` 才是提示词路由。旧 2B 已驻留时保存 4B 不立即卸载；下一次实际增强切换到 4B。Pack/auto seed 不因模型实跑获得验证 |
| H3 attention/sparse/runtime/compiler | 保存时立即更新 waiting H3 策略；claim 时解析，运行后保持 | Attention 已有 waiting 保存/重启及真实 running 保存/成片/重启证据；其他三项和 failed 排除仍是服务测试 |
| H3 视频 VAE | 按对应工作流的入队/执行策略解析 | 核对设置值与任务实际 VAE；不要套用上述四项加速设置的即时更新规则 |
| Spectrum/LoRA/保存 AV | Create 本次选择进入任务快照 | 设置或草稿更新不能改已入队选择；与 claim-time 例外区分 |
| ComfyUI/Python/model/output 路径 | 保存后所选实例扫描/运行时解析与历史兼容 | 离线多安装、在线实例一致、重启后旧输出定位 |

保存设置与启动恢复归一化是不同路径。构造 AppApi 测试草稿时必须满足当前模式约束：`video-policy.ts` 禁止 video 输入的 R2V 使用 Spectrum；`video-draft-normalization.ts` 在恢复时清理不合法值。6B-1 真实保存/重启使用合法输入并比较完整草稿，不通过忽略字段来掩盖差异。

Prompt 租约切换入口为 `prompt-application-service.ts` 的 `beginPromptRuntimeLease` / `releaseRuntime`；保存服务没有立即卸载旧模型。Queue 开始按钮在 `pages/queue/controller.ts`，claim 与 waiting 更新分别在 queue runtime service 和 H3 policy。History 恢复会由 `store.ts` 补旧内存字段，`history-query-service.ts.restoreHistoryFileSizes` 用实际 stat 填文件大小；重启审计按这两个明确规则比较，不能忽略任意对象差异。实际探针方法见 [设置探针表](../AGENT_ELECTRON_API_RUNBOOK.md#settings-probes)，覆盖状态只在 TASK 维护。

修改入口按层选择：Settings 表单/保存协调在 `src/renderer/pages/settings/`；保存及 waiting 策略更新在 `electron/services/settings-service.ts`，策略解析在 `src/core/h3-execution-policy.ts`；Prompt 请求由 `create/prompt-controller.ts` 组装，`prompt-application-service.ts` 读取保存设置，`src/core/prompt-models.ts` 定义后端，`prompt-runtime-manager.ts` 管理操作/驻留状态。不要把生成模型 ID 改成提示词后端 ID，也不要用一次 Attention UI 实跑推广四项设置均实跑。操作选择见 [设置探针表](../AGENT_ELECTRON_API_RUNBOOK.md#settings-probes)，本机验收范围由 TASK 维护。

Prompt 最小设置闭环见 [操作配方](../AGENT_ELECTRON_API_RUNBOOK.md#settings-prompt-smoke)：真实保存模型，缺文本/媒体时观察通知阻塞及零请求，补文本后真实增强追加版本。默认、--resident、--history 分别选择 waiting 保护、旧租约切换、单作品物理保护；H3 运行中设置用独立 running 探针。各自审计完整内容与重启，不能互相代替。已验收范围与未覆盖边界见[归档TASK覆盖矩阵](../archive/2026-09-27-agent-journeys/TASK.md#settings-coverage)，不在此复制第二份台账。

四个证据层必须分开：**文件存在 → 节点 schema → graph 可接受 → 实际输出**。Settings 离线扫描可用；runtime 尚未验证是中性，不等于安装缺失，也不是生成成功。ComfyUI 未启动时，运行任务要调用应用的 `startLocalService("comfy", settings)` 并等 ready，再扫 runtime；不能写“服务没开，无法验证”就收工。

本地单 runtime 启动会接管所配 listener，退出负责清理；remote connection-only。先确认资源归属。Prompt 与视频/图片/Upscale 共用重 GPU 仲裁；`prompt-resident` 与 queue profile 有转换，不能任意并行另启 Python。

<a id="image"></a>
## 图片编辑也经过同一闭环

独立 `imageDraft` → 模型 capability → Picture Slots / prompt / quality / 尺寸 → `enqueueImageEdit` → image task/runs → `imageHistory` project/version。文生图模型可无图；LaMa 必须 clean image + mask 且无 prompt；BiRefNet 无 prompt、透明 PNG；Paint guide 不能当二值 mask。不要把这些条件泛化到所有图片模型。

图片清空按钮 → 确认 → 只清内容/旧作品关联，不恢复默认模型或步数；生成参数继续沿用当前选择。文本 token 估算随输入原位更新，不计入参考图、不作为准入预算。Strata + Qwen2.1 增强 → 独立图片 profile（T2I/编辑及参考用途）→ 普通图片输出清理 → 新 prompt version；旧后端和 H3 不使用这套图片规则。规则来源与未验质量边界见[图片提示词资料库](../research/qwen-image-21-strata-editing.md)。

旧 H3 视频取帧图片方案与 Qwen2511 局部融合修复已退出活动选择；旧默认/可编辑草稿转 Qwen2.1，旧队列/历史保持身份，重新编辑保留父版本。融合使用现有 Qwen2.1 LoRA 入口；旧 Mask sidecar 保留，不自动作为 Paint 输入。

官方 MiniMax H3 Image 使用新 ID `minimax-h3-image`：文生图 / 最多 16 图编辑 → 官方 T2I/Edit Skill 增强 → H3 专用 32px 尺寸与 4096 短边输入 → 原生 6 步 Euler/Simple → 图片队列 / History。界面隐藏不适用的质量切换、Paint/Mask 和 LoRA。文件、核心 0.45.0、schema 分别检查；旧核心在上传前拒绝执行。升级后的真实输出与性能仍需单独验收，见 [H3 Image 任务](../tasks/2026-11-11-minimax-h3-image/TASK.md)。

4090 优先选 `minimax-h3-image-w4a8`：W4A8 DiT 与 NVFP4 AWQ 编码器必须配套就绪；缺任一组件保持阻塞，补齐后复用同一原生6步与图片任务链路。建议2048×2048单参考图起验；4K与多参考图保持可选，实际显存待测。原INT8选项与已排队配方独立。

现有 `guide image` 定位 capability/adapter 与校验；用户旅程应覆盖增删图、Paint/Mask 保存、切模型、prompt 完成回流、实际按钮、结果重编辑及版本 lineage。

MOSS SFT / PornMaster 为无参考图的文生图路径：缺提示词阻塞 → 填入自然语言或 JSON → 选择 25/50 步与尺寸 → 实际点击入队。复用提示词版本、增强、Seed 和批量；不显示上传、Paint/Mask 或编辑快捷项。从编辑模型带来的原图需显式移除后提交；增强走 MOSS 合约并保留 JSON 布局。验证区分文件/schema/UI task 与真实出图，来源和边界见 [MOSS 任务](../tasks/2026-10-21-moss-integration/TASK.md)。

BFS 换脸/整头：设置页来源链接手动补齐 Qwen 2.1 专用 LoRA → 离线扫描 → 图片编辑选择普通 Qwen 2.1 → 添加 BFS → 空 Prompt 填入可编辑作者指令（已有文本保留）→ Picture 1 目标底图 / Picture 2 参考头部 → 缺图阻塞与补齐恢复 → 实际按钮入队 → 冻结有序图片/LoRA/Prompt → 原图片工作流与 History。整头包含头发；Paint 会添加额外模型输入，应先清除；普通无 LoRA、其他图片 LoRA 和历史身份保持。详见 [BFS 任务证据](../tasks/2026-10-20-face-swap-lora/TASK.md)，未出图不宣称效果已验。

## 选择证据：每个改变都要走过它影响的边

正常退出旅程：主窗口系统关闭请求 → `electron/main.ts` 的 close hook / `handleWindowClose` → `finishWindowClose` → runtime.stop → 自有ComfyUI进程树清理 → window closed / app.quit。空闲本地app-owned路径已用正常系统关闭请求、同PID/session日志、进程/监听及129份History/草稿严格比较验证；复验按[退出配方](../AGENT_ELECTRON_API_RUNBOOK.md)。API预停+JS清理仍是另一种收尾证据；活动任务、未保存设置、remote及鼠标命中未扩大覆盖。

| 证据 | 命令/入口 | 能证明 / 不能证明 |
| --- | --- | --- |
| 旅程导航 | `harness:app -- guide <id>` | 精确入口与相邻场景；不运行应用 |
| 合成 Create 旅程 | `npm.cmd run test:journeys` | 生产 DOM/coordinator/controller → snapshot、按钮阻塞/恢复；端口为 fixture，不能证明 IPC/文件/GPU |
| 专项单元与组合 | guide 给出的 focused 命令 | mapping/状态/兼容性；不能代替实际点击 |
| 真实 UI 入队 | `harness:app -- enqueue-ui` | 当前启用按钮点击 → AppApi → 新 task；不自动启动队列 |
| 真实启动/环境 | `harness:app -- start-comfy`、`scan` | 所选应用服务路径；不证明生成 |
| 真实任务与文件 | `start-queue`、`wait-task --task <id>` | ID 关联 History 与非空媒体；还需播放、尺寸/音轨/质量检查 |
| 视觉交互 | 1280×800、1440×900 与首个断点 | 焦点/连续输入/滚动/播放/拖放/主要动作可达性 |

运行程序见 [Electron API runbook](../AGENT_ELECTRON_API_RUNBOOK.md)，回归层级见 [CHANGE_VERIFICATION](../CHANGE_VERIFICATION.md)。`verify` 绿灯只涵盖自动化层。报告逐个场景的 passed / failed / blocked / not-run，不给整张地图盖“全部验证通过”。

维护方式：改了某条边，就更新该节、对应场景导航和会失败的行为测试；不要全量读 1000 多条测试或复制 catalog 生成另一份易过期清单。新增测试先说清“哪种用户可见回归会让它失败”；字符串/hash/快照可保留做协议/兼容/资产完整性，但不能冒充用户旅程。

<a id="lan-browser"></a>
## 局域网视频浏览：设置开关 → 浏览器 → 同库整理

设置 → 系统 → 局域网视频浏览：开关保存后由桌面宿主启动 HTTP，显示当前 IPv4 网卡地址、复制与本机浏览器打开按钮；关闭或正常退出 App 后停止监听。端口冲突显示错误，改端口保存或重试恢复。不依赖 ComfyUI 在线。

外部 `src/web/` 不使用 preload；`/api/v1` 仅提供视频 DTO、facets、筛选分页、asset/version 封面与媒体流，以及收藏/评分/标签写入。浏览中采用固定顺序查询，整理不使当前手势序列跳动，返回列表后重算筛选并恢复锚点。桌面事件与串行持久化仍由原服务负责，409 冲突保留编辑草稿供重试。

播放器进度区透明；星标与分数为同一个按钮，在悬浮评分窗完成操作。用户新增的 i 信息窗只读展示 Prompt，通过 asset/version 专用接口按需获取，列表 DTO 不包含正文；长文本纯文本滚动显示，关闭按打开前意图恢复播放。服务仍不允许 Prompt 写入或读取完整执行参数。

```powershell
npm.cmd run harness:app -- guide lan-browser
npm.cmd run build
node scripts/harness/lan-browser-smoke.mjs
node scripts/harness/lan-browser-polish-smoke.mjs temp/lan-smoke-<输出目录>
node scripts/harness/history-cover-queue-smoke.mjs temp/lan-smoke-<输出目录>
node scripts/harness/restart-lan-smoke.mjs temp/lan-smoke-<输出目录>
node scripts/harness/close-lan-smoke.mjs temp/lan-smoke-<输出目录>
```

该 CPU 夹具生成三种比例的短 MP4，在隔离 App Settings 点击开关，并启动没有 `window.studio` 的独立 Chromium 窗口，检查双列/横竖屏、真实解码、手势、整理写回和停止监听。输出只进入 gitignored `temp`，不接触用户库，不运行 GPU。清理 helper 核对 fixture/PID/空队列后使用自有原生窗口正常关闭。真实手机/iPad Safari 编码、音频和跨设备防火墙可达性需另验；本机通过 LAN 地址访问不代表真机通过。

polish 复用仍在运行的同一夹具，以真实触摸与 Fetch 延迟验证加载圈、倍速时间连续性/无 seek 或重载、进度条精确落点与播放意图、滑屏/返回动画、暂停隐藏、返回顶部及 iOS 开关，并统计桌面缓存命中。restart 经正常关闭后重启同一 profile，同时检查封面/metadata 未重写、HTTP 直接返回及桌面无再次视频生产。

history-cover-queue 以已有 LAN 合成素材为种子建立新的自有 profile/空封面缓存（输出另一个 lan-smoke 目录），真实进入桌面 History，观察冷生产开始后滚动并切到 Create；断言卡片离开后所有已接受任务完成且各保存一次、没有滚动取消，回到列表读缓存。正常关闭再重启后检查图片/metadata 未改变且不再解码生产，并邻接验证详情播放；按其新输出目录调用 close-lan-smoke 回收。

网页开发可以运行 `npm.cmd run dev:web`（127.0.0.1:5174）；开发代理默认连已开启的 8790 服务。生产使用 `build:web` 输出，由 App 提供同源页面与接口。密码/配对按当前产品决定延后。
