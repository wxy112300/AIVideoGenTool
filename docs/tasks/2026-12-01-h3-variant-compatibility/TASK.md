# H3 变种兼容

## 当前状态

- 普通视频 LoRA 按 FL2VA／Ref2VA 的训练变种匹配 INT8、INT4、Q3、Pi-H3、Omni 和 10Eros-Max。Pi-H3 的 LoRA 接在官方 adapter 前。专用采样、PDD 输出头及输入素材合同按原配方校验。
- Full Run 新增 FL2VA INT4／Q3、Omni 和 10Eros-Max。Q3 使用 H3 专用 GGUF loader，Omni 与 10Eros-Max 保留各自的 VSA、dense backend 和步数。FL2VA INT4 新增时间轴关键帧，Pi-H3 和 Q3 复用边界帧续写链路。
- 从 History 继续 Q3 Run 时，按已接受 Run 的模型 ID 选择 GGUF 低显存运行策略。
- 两段原生 1080p、Motion Context 专用配方与 Continuum 的 Run 续跑仍按现有接口检查。完成 Full Run 后能否作为续跑前缀由真实 receipt 决定。

## 实际运行验收

第二批社区 LoRA 入库复核了 VBVR Pro V2、Motion Speed Slider v1.1、MPOV、Kissing Together v1、NSFW Unlocked V3、HMNSFW AIO v2.5 与 HMBreasts v2 的发布版本、文件名、字节数及 SHA-256。四个需要登录的入口改用对应 Civitai 版本页。MPOV 使用精确的 safetensors 链接，避开训练 ZIP。两款 Hearmeman 权重改用发布者的固定提交直链。AIO v2.5 添加 `hmmotion`，HMBreasts v2 的版本特定用词保留在自然句中。[Hearmeman 模型说明](https://huggingface.co/Hearmeman/minimax-h3-loras/raw/main/README.md)

复核 FL2VA、Ref2VA 及其在库衍生型号的选择兼容，以及 Continuum 的提示词和强度链路。速度滑块的 −8 至 +8 控制画面动作节奏。扫描两处配置的模型库，均未找到这批真实权重，GPU 生成待验收。

第二批入库的 125 项定向回归、带类型检查的生产构建和 440 项对比度检查通过。隔离 Electron 识别 7 个占位文件，从 FL2VA INT8 的缺首帧状态补齐素材，在 Create 按钮提交任务 `76bc8ef6-c04e-47c4-9603-d542e2cf82df`，确认冻结 Motion Speed Slider −0.5、AIO v2.5 的 `hmmotion` 和 20 步采样。隔离进程已退出，CDP 与测试 ComfyUI 端口均未监听。

全量单元测试降并发后通过 3574/3575，唯一超时的 Strata Agent 文件单独重跑通过 21 项。单独跑集成套件通过 119/132，剩余失败在依赖安装器、DLSS5 事务与库迁移用例，输出包含超时和临时目录清理错误。全量 `verify` 未通过。

社区 LoRA 接入追加 Cinematic V2、Realism Slider V1／V2 Base H3、Natural Face & Speech V2、Detail Slider V1 和 Mystic XXX v5 两种训练权重。FL2VA 八步切换到 v1.2，Ref2VA 新增独立的八步 v1.1。Cinematic 和旧 Turbo 的快照保留文件与采样身份。Realism Slider V2 使用标准 H3 的文件，裁剪到 HyperFlow Flash 专用层编号的文件不纳入当前型号。

社区 LoRA 的项目 `verify` 和更新后的 H3 Harness 共 156 项定向回归通过。隔离 Electron 扫描识别全部九项新增或替换权重的占位文件。真实 Create 路径经过缺输入、拖入首帧、选中 V2 皮肤／Cinematic V2／Detail Slider −0.5／FL2VA 八步 v1.2，然后点击生成得到任务 `4f799bb3-5bf3-44b3-aed1-e7ba48325cef`。确认任务冻结首帧、4 项 LoRA、八步与负强度。隔离 PID 和监听均关闭，本机两个模型库均未发现新权重，GPU 输出仍待实测。

提示词复核补齐了社区 LoRA 的用途说明，并将所选 LoRA 同时交给单段增强和 Continuum 导演。多段增强按请求捕获选件和强度，改变后拒绝晚到的结果。新权重沿用发布者的无触发词设定，旧 Cinematic 快照保留 DY。165 项定向回归和类型检查通过。

组合复核区分采样冲突和效果重叠。新任务拒绝 AfterMidnight 与使用 Simple 的当前 Ref2V Turbo 四／八步及 Ref2VA PDD 同用，已有队列保存的采样仍按原配方执行。Realism Slider 双版本及 Mystic 与已有成人向动作 LoRA 同用显示提示。原生和 Continuum 保留选件顺序，Pi-H3 的普通 LoRA 仍在 adapter 前。

`npm.cmd run verify` 通过 3521 项单元测试、132 项集成测试、类型检查与生产构建，以及 440 项对比度检查。

隔离 Electron 中选择 Pi-H3、2 步和 Realism People LoRA，点击实际生成按钮后取得任务 ID，并核对了队列快照。GPU 输出待验收，本地尚缺 Pi-H3 Continuum 专用适配器以及 FL2VA INT4／Q3 权重。安装权重后优先验证 FL2VA INT4 的两段 Full Run 和 Pi-H3 2 步加 LoRA 的实际输出，再检查音轨和接缝。

上游参考：[Pi-H3 的 LoRA 节点](https://github.com/Lakonik/ComfyUI-piFlow/blob/main/workflows/pi-H3-DWD.json) · [H3 GGUF loader 固定源码](https://github.com/molbal/ComfyUI-GGUF/blob/3ae2b682c5fdb77609171ceb66cc93f18b976ba1/nodes.py) · [PDD head bank 说明](https://github.com/Jalen-Brunson/ComfyUI-MiniMax-H3-PDD-Acc)
