# KJNodes 1.5.6 推荐更新

- 日期：2026-12-01；类型：patch；状态：推荐更新与静态回归完成。
- 授权范围：检查上游并提升推荐版本，不安装生产节点、不重启 ComfyUI、不下载权重。保留原有跟随上游 HEAD 的安装策略，不新增固定 installRevision。

## 基线与候选

- 当前推荐与本机源码均为1.5.5，`aa2b5ea5e7f61b51f5d26d726f23c1d74e951016`；本机 origin 为官方仓库，tracked status 无改动。
- 官方实时 HEAD 为1.5.6，`3775437db9f8ab0cca54d1afc79d589a9a27feb7`，提交日期2026-11-27；版本来自 pyproject。GitHub Release API 本次不可用，不据此宣称没有 Release。
- 本机核心 SHA 为 `7c78b5641ab2d6cb7f7766a183a8a43a59de0a8b`。本次没有使用历史核心/节点身份替代当前读取结果。

## 变更与兼容性

- 相比1.5.5共5次提交、7个文件变动：新增实验性 `SkipDiTBlocksKJ`、`MingImagePromptBuilderKJ` 与 `LatentPatchGridRemoveKJ`，修复 Ideogram 颜色输入非hex/非字符串容错。网格移除面向 Ming-Image 等模型的latent patch偏移，不自动用于H3。
- Python依赖声明与 requirements.txt 不变。新增 Ming 模块使用现有 Comfy API/Ideogram helper 和标准库，没有新增权重要求。
- `get_sage_func`、`PathchSageAttentionKJ`、`VRAM_Debug`、`ModelPreviewOverrideKJ` 与推荐/本机基线 AST 等价；预览实现文件无改动。注册字典显式节点只新增上述3项，没有移除原节点；保留原有展开映射。
- 应用不接入新增节点，不自动启用跳层，不更改现有生成图、参数、旧队列或History。GPU导入、实际生成、速度/显存/画质与升级回退未验证。

## 验证

- 候选29个Python文件语法解析通过；源码AST/依赖/注册审查结果保存在忽略目录 `temp/kjnodes-audit-20261201.json`。官方源码独立副本位于 `temp/kjnodes-source-20261201`，未修改生产实例。
- catalog、scanner、H3执行策略与工作流契约4文件55项测试通过；`npm.cmd run typecheck` 通过。
- 本轮仅catalog推荐与文档更新，未改runtime策略或UI，无需GPU/界面入队验证；不把静态证据当作实际生成成功。本轮未重跑完整verify。
- 未启动测试服务或GPU，未改共享dist或生产Python包，无运行资源需清理。

## 来源

- [官方候选源码](https://github.com/kijai/ComfyUI-KJNodes/tree/3775437db9f8ab0cca54d1afc79d589a9a27feb7)
- [与1.5.5比较](https://github.com/kijai/ComfyUI-KJNodes/compare/aa2b5ea5e7f61b51f5d26d726f23c1d74e951016...3775437db9f8ab0cca54d1afc79d589a9a27feb7)
