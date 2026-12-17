---
name: local-video-studio
description: 在 Local Video Studio 仓库修改或测试 Create、Prompt、Extend、History、Upscale、Settings 和 ComfyUI 运行链路时使用。按用户旅程定位实现，操作真实 Electron AppApi，并分层验证 UI 入队与实际输出。新增 H3 视频模型或 LoRA 时，先验 INT8，再核对同系列功能覆盖。
---

# Local Video Studio

从仓库根运行 `node scripts/app-harness.mjs guide <id> --brief`。仅在不知道旅程时用 `node scripts/app-harness.mjs list --brief`。按返回的 paths、focused 和 checks 选相关入口和验收项。需要流程图时只读 map 对应章节。完整 JSON 去掉 `--brief`，或用 `--output <file>` 同时留存。

## 按需读取

- 新 H3 模型或 LoRA 先走 `h3-compatibility`，按[兼容性](operations.md#h3)先验 INT8 再核对同系列。评估上游升级用[升级 Skill](../comfy-upgrade-assessment/SKILL.md)。
- Create、Prompt、Extend、History、Upscale、Settings 和资产变更按[邻接场景](operations.md#checks)选相关条目。测试要能捕捉用户可见错误，变更流程同步旅程图和 `scripts/harness/journeys.mjs`。
- 操作真实应用前读[启动与收尾](operations.md#runtime)。只用自有隔离 state、端口和素材，通过 loopback CDP 操作 `window.studio`。本地离线由应用启动，远端仅连接。检查隔离队列后才能启动全部等待任务。

## 验收

UI 提交验证缺输入、可见原因、恢复、真实按钮和新 task/operation ID。Prompt 全空时确认无模型请求。API 调用、模拟 DOM 和真实生成分层报告。按 [CHANGE_VERIFICATION](../../../docs/CHANGE_VERIFICATION.md) 验收，核对 History 文件、播放与实际媒体属性，清理本次资源。
