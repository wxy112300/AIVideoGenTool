# llama-cpp-python 0.4.9 推荐更新

日期：2026-12-01 · 类型：patch · 状态：推荐更新与仓库验证完成，生产Python未升级

## 范围与版本

- 用户授权继续提升推荐。更新推荐常量、固定wheel选择与检查，不安装生产Python、不下载权重、不启动或重启ComfyUI。
- 推荐/实际基线均为0.4.8，实际包0.4.8+cu130、Python3.12.11、Torch2.10.0+cu130。实际Prompt Writer为be692a495ac347634fef9334502477c93f2ba86e，MultiModal为b305642e711b84fefdf5d27db6860c086b1f3015。
- 候选0.4.9固定源码eee0c2e7c3de0a450190236ddf83b37bfca11d38，vendor llama.cpp为779b413a673d8c05b3be7c7108bf5d5e45841f9b。官方Git refs与发行资产页核对25个Windows wheel，均支持cp310–cp314；API限流，未使用其失败结果判断版本。
- CUDA12.4/12.6/12.8发行日期20261201，CUDA13.0/13.1为20261130；使用共享catalog日期表选择，不用统一日期拼出404。暂无0.4.9-cu132，13.2明确映射13.1并记录回退，保留安装后import/GPU自检。此13.x小版本回退有NVIDIA兼容原则依据，但不等于已完成真实13.2环境验证。

## 变化与兼容边界

- Python推理迁移至llama_batch_ext，预填充可缩小重试区间，改进递归状态回滚与microbatch约束；高层Llama构造参数未增删，pyproject依赖声明与0.4.8一致。绑定与原生DLL必须整包更新，不能混用。
- 新增Inkling2 Mini图像聊天及DFlash2/DSpark配合，不为本应用自动启用这些模型或推测解码，也不外推上游5090样本的提速到本机。
- llama_chat_format.py保持一致，Gemma4/Qwen35/MTMD导出和GGMLType保留；多模态模板补齐generation标签、loopcontrols和tojson支持。实际节点源码无LlamaBatch/llama_batch_/_batch/_ctx内部调用，继续使用高层接口；已有Gemma非thinking、Qwen logits与共享运行时兼容补丁不变。
- 兼容范围>=0.3.34,<0.5和已有就绪包复用不变；旧CUDA12.5/12.7/12.9回退、未知ABI拒绝、失败日志和下载进度保留。非Windows原有路径不变。
- 证据到官方源码、资产存在性、实际调用静态检查和应用逻辑测试；未下载校验wheel二进制digest、未导入候选DLL、未真实GPU生成或回退。

## 验证

- settings-runtime harness guide已读取；候选llama_cpp下26个Python文件AST通过，25个资产名与5种ABI逐项核对。定向4文件142项通过，包括13.2回退与日志、不同发行日期、设置低于/等于/高于推荐线及安装后自检。
- 独立快照完整门禁：单元352文件3545项、集成7文件132项、干净类型构建与440项对比度全部通过，无失败重试。最终自有代码与快照一致。
- 快照temp/llama-049-verify-20261201仅用于验证，未清理共享dist；验证结束移除自有node_modules联接。未创建常驻服务、监听端口或GPU任务，不需要停止生产进程。
- 证据在忽略目录temp/llama-upgrade-20261201及temp/llama-*-20261201.log；不提交用户state、机器路径、媒体或模型。

## 来源

- [正式CUDA13.0发行](https://github.com/JamePeng/llama-cpp-python/releases/tag/v0.4.9-cu130-win-20261130)
- [固定源码更新记录](https://github.com/JamePeng/llama-cpp-python/blob/eee0c2e7c3de0a450190236ddf83b37bfca11d38/CHANGELOG.md)
- [0.4.8到0.4.9比较](https://github.com/JamePeng/llama-cpp-python/compare/ef94af52be6d1d9ab22a5905eec1aec9d411de30...eee0c2e7c3de0a450190236ddf83b37bfca11d38)
- [NVIDIA小版本兼容原则与限制](https://docs.nvidia.com/deploy/cuda-compatibility/latest/minor-version-compatibility.html)
