# PlagueKind H3 SLA Attention 1.6.10 推荐更新

日期：2026-11-30 · 类型：patch · 状态：推荐更新与仓库验证完成，生产节点未升级

- 授权范围：更新推荐与固定安装提交，不安装生产节点、不改依赖、不启动ComfyUI、不下载权重。
- 推荐/实际安装基线均为1.6.8 `b4570da666c991f8f1661dc0f6b84c550eba29e8`，实际tracked文件干净。候选为官方HEAD源码1.6.10 `f30339eb697c5d82ff227eac209bda0538122520`。实际核心仍为 `7c78b5641ab2d6cb7f7766a183a8a43a59de0a8b`。
- 变化：1.6.9新增RefMod Master（缺上游包时只注册、执行才提示缺依赖）、改进组合节点参考模块处理；1.6.10解释无description时prompt_hint为空。包内视频放大器升级0.7.5，含face_pass自动/开/关、低显存分块、统一进度及TAESD预览修复，增加包内AdaLN/稀疏实现。
- 与1.6.8相比，SLA整个子目录、根加载器和声明依赖完全未变，最低版本不变。应用现用稀疏参数、旧队列/History和独立MMH3放大路径不变；不自动接入RefMod或新放大器，不将上游能力当作应用新增功能。
- 候选34个Python文件通过AST语法检查。实际选中核心独立CPU进程导入候选，注册19节点，相对基线只新增PK_CreateH3RefModMaster，无移除；H3SLAAttention输入schema与1.6.8完全一致。未监听端口或进行GPU计算。
- 最终focused 6文件206项通过。快照首次测试在复制未完成时启动而缺少config，等待准备完成后重跑；目录回归随后发现兼容说明误挂到Writer，已移回SLA并增加commit/sourceUrl断言。全量单元3501项通过，唯一失败即该目录测试；修正后的最终目录6项通过，复用其余350文件结果。集成7文件132项通过，最终干净类型构建通过，对比度440项通过。
- 未做生产安装、在线object_info、真实生成或性能/质量比较。
- 日志为忽略目录temp/sla-*-20261130.log。构建只在自有快照temp/sla-verify-20261130内执行，未清理共享dist；最终两份自有代码与快照一致，验证结束移除自有node_modules联接。CPU导入进程已结束，无常驻服务、端口或GPU任务。
- 忽略目录temp/sla-upgrade-20261130保存官方固定源码、schema与导入日志。未提交用户state、机器路径、模型或媒体。

来源：[官方固定源码](https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/tree/f30339eb697c5d82ff227eac209bda0538122520) · [1.6.8到1.6.10比较](https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/compare/b4570da666c991f8f1661dc0f6b84c550eba29e8...f30339eb697c5d82ff227eac209bda0538122520)。
