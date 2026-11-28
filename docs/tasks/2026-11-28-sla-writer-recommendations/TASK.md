# SLA Attention / Prompt Writer 推荐更新

日期：2026-11-28 · 类型：patch · 状态：推荐更新与仓库验证完成，生产节点未升级

## 范围与身份

- 用户授权提升两包推荐版本。仅更新仓库推荐、固定安装提交与兼容记录；不替换生产节点、不安装依赖、不下载权重、不启动或重启ComfyUI。
- SLA：推荐与本机源码1.6.5 `0ad29e48adc45ca2d9d7cb2b6bdfa577130f6ee0` → 源码1.6.8 `b4570da666c991f8f1661dc0f6b84c550eba29e8`，无正式Release。实际origin正确，tracked文件干净，只有未跟踪Python缓存。
- Writer：推荐与本机v0.4.8 `47514b86c573167f5d0cae2b9d5184c009e332e1` → v0.4.9 tag `be692a495ac347634fef9334502477c93f2ba86e`。本机4个tracked文件含应用适配，保留原样；新版7个受管理文件已独立回放当前适配器。
- 实际选中核心 `7c78b5641ab2d6cb7f7766a183a8a43a59de0a8b`（v0.46.0-58）。API限流，改用官方Git refs、完整源码和固定tag；缓存网页仍显示旧Writer release，候选身份以官方v0.4.9 tag及版本文件为准，不混入Standalone 0.1.11。

## 更新与边界

- SLA新增可选token_aug和ref_bias，默认分别为0和0.0。Kitchen新版参数按签名探测，旧版提示后忽略；Triton路径不自动使用它们。dtype从实际约束探测，缺失时保守使用bf16；连续保护区避免不必要重排，保持内核64-token键块约束。收益尚未GPU测量。
- H3 cache改为包装核心_run_blocks并委托原实现，避免复制整个_forward；只在使用该缓存节点时生效，不为本应用打开新的缓存策略。根加载器与依赖声明未变，18节点CPU注册成功，H3SLAAttention旧输入全部保留、新增两项可选输入。
- Writer新增H3Image文生图/编辑提示词、Ollama精确上下文及Sequence短缺说明，修复生成期间覆盖新编辑/活动草稿。新增功能属于上游UI，本次不宣称应用已接入。
- 原有/h3studio服务入口、视频请求必填项与返回路径保持。GGUF后端改动仅涉及新图片模式的文本/多模态选择；共享llama安装过滤、Gemma模板与非thinking、batch=256、原生abort、清理兼容层保持。requirements与Python最低版本不变，上游requirements-gguf的<0.4限制继续由应用现有共享安装/诊断适配处理。
- 应用推荐不是最低门槛，两包最低版本不变；未改用户设置、队列快照、History或现有稀疏/放大路径。

## 验证

- 已读取settings-runtime harness guide。候选全部Python语法解析通过（SLA31文件，Writer86文件）。Writer7文件补丁回放、再次运行幂等及原生abort保留通过。SLA在不监听端口的独立CPU进程注册18节点。
- focused 6文件206项通过，覆盖catalog/scanner/installer、Writer兼容与H3工作流/执行策略。独立快照完整门禁：单元351文件3490项、集成7文件132项、类型检查与干净构建、对比度440项均通过。最终自有代码与已测试快照一致；本次无失败重试。
- 未做实际安装、在线object_info、GPU生成、取消实测或性能/质量A/B，不声称这些层已验。
- 验证日志为忽略目录temp/nodes-*-20261128.log，快照temp/nodes-verify-20261128。构建未清理共享dist；完成后移除自有node_modules联接。未创建常驻服务、监听端口或GPU任务，无需停止生产进程。
- 官方Git隔离副本、源码差异、schema与回放结果留忽略目录temp/nodes-upgrade-20261128，不提交用户state、路径和媒体。

## 来源

- [SLA固定源码](https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/tree/b4570da666c991f8f1661dc0f6b84c550eba29e8)
- [SLA基线到候选](https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/compare/0ad29e48adc45ca2d9d7cb2b6bdfa577130f6ee0...b4570da666c991f8f1661dc0f6b84c550eba29e8)
- [Writer v0.4.9变更记录](https://github.com/duckyshell/ComfyUI-MiniMaxH3-Prompt-Writer/blob/be692a495ac347634fef9334502477c93f2ba86e/CHANGELOG.md)
- [Writer基线到候选](https://github.com/duckyshell/ComfyUI-MiniMaxH3-Prompt-Writer/compare/v0.4.8...v0.4.9)
