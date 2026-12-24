# MWITools DPS 模块

本目录是 MWITools 内置 DPS/HPS/承伤统计的唯一源码入口。初始实现迁移自
`galaxy-cow-dps` 1.0.50（提交 `fa4d36b`），原作者 ZhuLiMoon / Stella，
按 MIT License 使用；后续版本直接在 MWITools 中维护。

模块通过 ES module 显式导入依赖，由 `index.js` 接入 MWITools 的功能生命周期
和通配游戏消息流，不会自行安装第二个 WebSocket/MessageEvent 钩子。

| 文件                     | 职责                                 |
| ------------------------ | ------------------------------------ |
| `00-bootstrap.js`        | 启动、资源、设置与公共工具           |
| `10-combat-sources.js`   | 职业识别、调试探针与伤害来源         |
| `20-session.js`          | 战斗会话、诊断与原始捕获             |
| `30-history.js`          | 历史存储、片段选择与视图模型         |
| `40-socket-parser.js`    | 战斗消息解析与归属                   |
| `damage-credit.js`       | 直接增伤来源、后台模拟与实时伤害分配 |
| `50-graph-components.js` | 趋势图、明细浮层与排行组件           |
| `60-main-panel.js`       | 主面板、工具栏与窗口交互             |
| `70-recount-compat.js`   | 兼容排行面板                         |
| `90-application.js`      | 应用装配、事件连接与公共接口         |

用户界面与导出报告统一使用 **MWI DPS Tracker** 名称。正式服和测试服的战斗历史、
活动快照及战斗缓存共享同一脚本管理器内 500 KB 的预算。清理时优先保留收藏。访问
原站点时会迁移旧的 `kikimeter:*` 战斗数据，普通设置仍单独保存。
