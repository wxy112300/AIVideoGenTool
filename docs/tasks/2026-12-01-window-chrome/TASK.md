# Windows 标题栏衔接

日期：2026-12-01 · 类型：patch · 状态：实现与回归完成，独立原生窗口验收通过

- 用户批准轻薄深色标题栏、去重标题、与页面自然衔接，特别要求关闭按钮红色hover。
- Windows采用Electron titleBarStyle hidden + titleBarOverlay，保留原生最小化/最大化/关闭、红色关闭hover、拖动与系统窗口行为；不手画窗口按钮。真实窗口title继续保留应用名称/版本供任务栏与关闭流程使用。其他平台保持原生窗口框。
- 32px固定拖动层在#app之外，颜色取当前生产CSS的canvas/text-2，按palette/depth变化同步；不另建调色板。可选typed preload窗口能力只在Windows存在，IPC校验主窗口sender及纯hex颜色。
- 顶部sticky offset计入标题栏，历史时间轴使用顶栏bottom；全屏隐藏拖动层。Windows原生全屏不触发网页媒体查询，补充enter/leave-full-screen事件及页面加载后的状态通知；进入/退出使用明确布尔值，避免原生isFullScreen查询尚未稳定的时序问题。页面切换不替换标题栏，关闭流程、未保存设置与运行任务确认保留。
- 完整快照单元3551项通过，唯一失败为新增IPC仍被旧99频道边界清单排除；补齐100频道及window-shell owner后通过。集成7文件132项、干净类型构建与对比度440项通过。最终原生全屏边界与renderer能力/启动补验10文件77项及类型检查通过，复用无关完整回归结果。
- 独立Electron窗口使用生产windowChromeOptions/sync/bind、生产renderer标题层和renderShell/CSS：四页切换及滚动时bar.top=0、header.top=32，15种palette/depth同步，1280×800与1440×900截图，最大化/恢复、原生全屏隐藏/退出恢复全部通过。已取得并查看原生窗口截图；证据temp/window-chrome-verify-20261201/temp/chrome-ui/report.json。
- Computer Use两套连接初始化均超时，未完成实际鼠标悬停/拖动抓帧。关闭hover依据当前Electron43.2.0的win_caption_button.cc中原生VIEW_ID_CLOSE_BUTTON分支，颜色为#E81123；实现保留原生控件，不覆写该hover。
- 用户截图中的EPIPE来自首次独立测试入口：Vite生成HTML位于site/temp/chrome-ui，错误路径触发异常日志，GUI启动命令已退出导致console.error写入关闭管道。已修正相对路径并用持续文件描述符和同步子进程等待，后续测试正常退出status0，处理错误只写测试error.log，不再弹窗。此问题不在生产窗口代码。
- 验证构建只在独立快照执行，未覆盖共享dist；完成后移除自有node_modules联接。自有测试主进程剩余0，没有启动/停止用户ComfyUI或改用户资料。临时证据与日志留temp/；窗口创建选项需重新构建并重启后生效。
- 后续截图暴露通知仍从视口12px定位，被32px标题栏覆盖：通知补上标题栏高度，窄屏保留现有顶栏/标题区避让；共享浮层向上展开也计入安全区，全屏高度0时恢复原位置。按用户补充增加主题line色的1px边界，保持原生按钮和标题栏高度。
- 修正补验：4文件48项测试、类型检查、440项对比度通过。独立原生窗口1440/1280宽通知top44、标题栏bottom32；1024宽通知top167，关闭按钮命中可达，分隔线计算高度1px。已查看notice-1280.png；复用前轮无关完整回归，未启动GPU或改共享dist。
- 滚动条补验：旧固定蓝灰scrollbar-color会覆盖WebKit主题滑块样式，改为auto以采用6px主题n7/n8圆角滑块，隐藏箭头及角落底色，提示词局部旧色同步移除。html/body轨道均避让32px标题栏（Chromium使用body传播至视口，仅html计算值正确仍不足以证明实际显示）。最终原生截图确认滑块从标题栏下方开始；不改滚动容器、scrollTop和历史恢复。邻接26项测试、440项对比度通过，复用前次类型/完整构建结果；独立窗口正常退出。
