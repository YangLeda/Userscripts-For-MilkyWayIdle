const STORAGE_KEY = "MWITools_opinion_center_seen_announcements_v1";

export const ANNOUNCEMENTS = Object.freeze([
  Object.freeze({
    id: "26.4.25",
    version: "26.4.25",
    publishedAt: "2026-12-24",
    title: Object.freeze({
      zh: "26.4.25 更新公告",
      en: "Version 26.4.25 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "行动队列：耗时与按钮同行，窄屏也能拖动和删除。预计结束时间扣除当前轮已用时间，行动完成后自动重算。",
        "任务与采购：生产页和任务火车会计入本项目预留的材料，重复加购只补缺口。补齐后不再误报缺料。",
        "购物车：一次完成多件时按实际次数更新项目，避免完工后重复补买。库存刷新时仍能加购、删除和清空项目。“下一项”按钮和快捷键都能切到最后一种材料。",
      ]),
      en: Object.freeze([
        "Action queue: Times stay beside drag and delete controls on narrow screens. Finish times account for elapsed progress and refresh after each cycle.",
        "Tasks and shopping: Production and task trains count stock reserved for the same project. Adding again covers only the shortfall. Buying enough clears the warning.",
        "Cart: Projects count every action completed in a cycle to avoid buying materials again. Add, delete and clear controls stay usable during inventory updates. Next and its shortcut reach the last material.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.24",
    version: "26.4.24",
    publishedAt: "2026-12-06",
    title: Object.freeze({
      zh: "26.4.24 更新公告",
      en: "Version 26.4.24 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "DPS：正式服与测试服共享 500 KB 战斗存储上限，定期清理并优先保留收藏。访问旧站点时迁移记录，手动采集有上限，早期重连片段会合并并保留累计数据。",
        "战斗界面：队员的 DPS 或 HPS 视图跨波保留。光环更清楚且可隐藏，怪物提示不再显示采集利润。",
        "任务：普通怪和首领的地图编号可独立使用。任务火车自动开启所需功能。从任务页打开行动后，手动输入的次数会保留。",
        "采购与规划：项目按顺序预留库存，购齐后保留项目。仓库手动刷新，购物车可固定打开，火车可返回当前站。切配装后仍等游戏确认入队再换站。房屋目标更易删除，重绘时合并刷新。空数量的缺料提示保持原位。",
        "生产与队列：摘要使用游戏的采集和加工加成。耗时读取游戏时长，支持葡语小数逗号和点金材料等级。关闭摘要仍可按次数查看耗时。队列单列耗时，前序无限或未知时仍显示后续行动自身的耗时。",
        "库存与市场：减少识别和估值开销。饰品和精炼装备显示实际穿戴等级。市场内双击库存装备可定位物品及强化等级。",
        "资产与盈亏：标准强化采用 148 级和 +18 星辰强化器。精炼宝箱只扣钥匙。公会代币可计资产，变动不计利润。新增现金变化、库存近 7 日日均及三张评分／资产卡开关。登录后自动补齐今日浮动。",
        "设置与导出：全量或分类重置设置会保留记录和规划。启动会重试读取设置，仅在确认未完成时打开引导，读回已保存状态后才重新载入。公会兑换偏好暂时不可读时仍可载入设置。导出至 shykai 模拟器包含可用的神龛等级。",
      ]),
      en: Object.freeze([
        "DPS: Live and test share a 500 KB combat storage limit with periodic cleanup that favors favorites. Older data migrates when you visit its site. Manual captures are capped, and merged reconnect fragments preserve cumulative stats.",
        "Combat display: Each teammate's DPS or HPS view stays selected across waves. Aura icons are clearer and can be hidden. Monster tooltips omit gathering profit.",
        "Tasks: Normal and boss zone numbers work independently. Task trains enable their required features. Counts entered manually after opening an action from a task are kept.",
        "Shopping and planning: Projects reserve stock in order and stay after shopping. Refresh stock manually, pin the cart, or return to the current train stop. Trains wait for queue confirmation after loadout changes. House goals are easier to remove, redraws combine refreshes, and the shortage prompt stays in place with an empty count.",
        "Production and queues: Summaries use game gathering and processing buffs. Estimates use game durations, Portuguese decimal commas, and material levels for Coinify. Count estimates work with summaries off. Queue durations have their own row and remain visible after infinite or unknown earlier actions.",
        "Inventory and market: Item lookup and valuation cost less. Accessory and refined gear badges show equip levels. Double-click inventory gear in the market to select its item and enhancement.",
        "Assets and profit: The baseline uses level 148 and a +18 Celestial Enhancer. Refined chests deduct only keys. Guild tokens can count as assets while their changes are excluded from profit. Added cash change, seven-day inventory averages, and three score and asset card switches. Today's change fills in after login.",
        "Settings and export: Full or category resets keep records and plans. Startup retries settings reads, opens setup when confirmed incomplete, and checks the saved completion before reloading. An unreadable guild credit preference leaves settings usable. shykai exports include available shrine levels.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.23",
    version: "26.4.23",
    publishedAt: "2026-10-19",
    title: Object.freeze({
      zh: "26.4.23 重要更新",
      en: "Version 26.4.23 important update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "DPS：战斗历史改为有上限的快照，迁移校验后分批清理旧字段和删除标记，支持新旧备份导入；旧版游戏标签请刷新后继续记录。职业、武器缓存最多保留 256 人，不再反复写共享设置；手动采集增加条数与总大小限制，关闭 DPS 后释放。频繁重连的较早片段自动合并，保留累计统计。",
        "后台战斗：消息处理不再依赖后台会变慢的定时器，避免挂机战斗时待处理消息持续堆积；保留消息顺序与完整性。",
        "内存：人物资料面板未出现或已关闭时，着装评分与导出按钮共用有超时的等待，停止无限递归和长期轮询；较新的资料请求取代旧请求。意见中心复用页头入口，避免页头重建后保留旧页面；不再向控制台输出完整初始化数据。",
        "任务：收到完整任务列表时移除已消失的旧任务 ID，避免已知任务集合长期累积，保留当前新任务标记。",
        "意见中心：关闭功能或切换角色后停止后续轮询，晚到的响应不再更新旧面板或其他角色的入口。",
      ]),
      en: Object.freeze([
        "DPS: Battle history now uses bounded snapshots; migration verifies them before deleting legacy fields and tombstones in batches, with support for old and new backup imports. Refresh older game tabs to continue recording. Class and weapon caches keep at most 256 players without repeatedly writing shared settings. Manual captures have message and size limits and are released when DPS is disabled. Earlier reconnect fragments are combined while preserving cumulative statistics.",
        "Background combat: Message processing no longer relies on timers that can slow down in background tabs, preventing a growing backlog during idle combat while preserving every message in order.",
        "Memory: Gear scores and export buttons now share a timed wait when the profile panel is missing or closed, avoiding endless promise recursion and polling. Newer profile requests supersede older ones. The feedback center reuses its header launcher so rebuilt headers can be released, and full initialization payloads are no longer printed to the console.",
        "Tasks: Full task snapshots discard missing old task IDs, preventing the known-task set from accumulating while retaining current NEW markers.",
        "Feedback center: Disabling the feature or switching characters stops further polling; late responses cannot update a destroyed panel or another character’s launcher.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.22",
    version: "26.4.22",
    publishedAt: "2026-10-13",
    title: Object.freeze({
      zh: "26.4.22 更新公告",
      en: "Version 26.4.22 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "发布：移除调试专用脚本、构建入口、启动诊断面板和详细追踪，正式版保留自动清理旧公会经验存储的功能。",
        "存储与启动：启动时分批删除已移除的公会经验功能留下的本地历史、共享记录、压缩数据页、恢复副本、迁移标记与旧经验数据库，不读取或解压历史内容。其他设置、资产历史、DPS 历史及仍在使用的公会功能保留；清理失败会在下次启动重试，旧标签页占用数据库时会提示关闭。",
        "备份与恢复：新备份不再包含已移除的公会经验历史，导入旧备份时跳过这部分数据，避免清理后的历史重新出现。",
      ]),
      en: Object.freeze([
        "Release: Removed the dedicated debug script, build entry, startup diagnostic panel and detailed tracing. The production release retains automatic cleanup of retired guild XP storage.",
        "Storage and startup: Startup deletes retired guild XP local history, shared records, compressed pages, recovery copies, migration markers and the old XP database in batches without reading or decompressing history. Other settings, asset history, DPS history and active guild features are preserved. Failed cleanup retries on the next startup; a database held by an old tab prompts you to close it.",
        "Backup and recovery: New backups exclude retired guild XP history, and older backup imports skip it so removed archives cannot reappear.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.21",
    version: "26.4.21",
    publishedAt: "2026-10-12",
    title: Object.freeze({
      zh: "26.4.21 更新公告",
      en: "Version 26.4.21 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "公会：移除本地公会经验采样、经验总览、成员与公会榜经验速率、闲置成员显示及相关设置。公会信用点兑换、建筑提示和技能排行榜增强继续保留。",
        "性能与存储：停止公会经验历史的自动读写和登录后台整理，消除该模块反复压缩历史造成的主线程阻塞。已有经验历史保留供统一备份与恢复使用。",
      ]),
      en: Object.freeze([
        "Guild: Removed local guild XP sampling, XP overview, member and guild leaderboard XP rates, idle-member display and their settings. Guild credit exchange, building hints and skill leaderboard enhancements remain available.",
        "Performance and storage: Stopped automatic guild XP history reads, writes and login-time archive processing, eliminating main-thread stalls from repeated history compression in this module. Existing XP archives remain available through unified backup and restore.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.20",
    version: "26.4.20",
    publishedAt: "2026-10-10",
    title: Object.freeze({
      zh: "26.4.20 更新公告",
      en: "Version 26.4.20 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "存储与启动：修复经验历史与删除标记持续堆积、增加脚本管理器消息超限风险的问题。历史改为压缩分页保存，校验后清理旧存储；过期删除标记不再无限增长，旧标签页不能恢复已过期的样本。迁移分批执行，保留设置、有效历史、跨站同步和旧备份导入能力。",
        "备份与恢复：大量共享记录分批读写，避免整库一次传输；历史保存失败时保留上一份数据，旧版本按字段保存的经验记录也会自动整理。",
      ]),
      en: Object.freeze([
        "Storage and startup: Fixed accumulating XP history keys and deletion markers that increased the risk of exceeding userscript-manager message limits. History now uses compressed pages; legacy storage is removed after verification. Expired deletion markers no longer grow indefinitely and stale tabs cannot restore expired samples. Migration yields between stores and preserves settings, valid history, cross-site synchronization and old-backup imports.",
        "Backup and recovery: Large shared stores are read and written in batches rather than transferred at once. Failed history writes preserve the previous data, and older per-field XP records are automatically consolidated.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.19",
    version: "26.4.19",
    publishedAt: "2026-10-03",
    title: Object.freeze({
      zh: "26.4.19 更新公告",
      en: "Version 26.4.19 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "库存：修复分类标签与缓存忽略资产计入设置的问题，牛铃、任务代币和公会／地下城代币统一遵守开关；全部、分类、最爱和搜索结果按同一口径估值，切换标签继续复用快照。",
        "市场：修复市场列表移除后仍保留旧游戏界面的内存占用，列表重建后自动恢复挂单价格填充。合并同时发生的市场数据请求，接口失败或限流时暂停重试并沿用缓存；刷新页面也遵守冷却时间，避免重复请求。",
        "性能：减少重复脚本检测的全页扫描，优化共享历史索引与公会曲线计算，释放成员和榜单不使用的曲线缓存。公会历史采样改为小批处理，连续更新合并执行，减少集中计算对页面操作的阻塞。",
        "启动：游戏先读取原始网络消息，再分批处理插件消息，插件报错不再中断游戏读取；未使用角色的历史迁移延后分批执行。",
      ]),
      en: Object.freeze([
        "Inventory: Fixed category tabs and cached values ignoring asset inclusion settings. Cowbells, task tokens and guild/dungeon tokens now consistently follow their switches across All, category, Favorites and search views. Tab changes continue to reuse the snapshot.",
        "Market: Fixed memory retained by the old game interface after market lists are removed; price autofill resumes when a replacement list mounts. Concurrent market-data requests now share one fetch; failures and rate limits pause retries and reuse cached data. Reloads also honor the cooldown to avoid repeated requests.",
        "Performance: Reduced full-page duplicate-script scans, optimized shared-history lookups and guild trend calculations, and released unused member and leaderboard curve caches. Guild history sampling now yields between small batches and coalesces overlapping updates to reduce interference with page input.",
        "Startup: The game receives original network messages before plugin processing runs in batches; plugin errors no longer interrupt the game's message reads. Inactive-character history migration now runs in deferred batches. ",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.18",
    version: "26.4.18",
    publishedAt: "2026-09-28",
    title: Object.freeze({
      zh: "26.4.18 重要更新",
      en: "Version 26.4.18 important update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "性能：修复共享存储与公会经验历史引起的严重卡顿，按成员保存经验、批量读写并复用未变化的数据；首次迁移分批处理，语言缓存和迁移标记保持本站独立。",
        "库存：适配全部、最爱、分类标签和搜索结果，切换后恢复价值角标与排序；保留最爱置顶，锁定物品仍计入资产。",
        "市场计算：普通税率调整为 4%，牛铃袋维持 18%；适配普通与强化物品价格步进，修复不同语言的小数点和千分位解析。",
        "任务：修复生产与战斗窗口的任务返回、关闭后仍返回、关闭自动整理后顺序变化，以及刷新图标不更新；仅在可用的“前往”旁显示规划火车。",
        "购物车与筛选：下一项按购物车顺序循环，区分强化等级，兼容删除、重排和快速点击；市场筛选独立即时生效，关闭后恢复显示。",
        "生产规划：汇总多个计划的共享材料需求，库存只扣一次，重复加入不增加购物数量，保留手动添加量；支持第二步删除房屋目标、普通神射护腕制作链和单站计划。",
        "装备与经验：护符等装备显示真正的需求等级；修复动作窗口复用时沿用旧经验或耗时，以及本地化数字造成的经验估算错误。",
        "战利品：全部打开改为右键库存中的当前战利品，使用原生开箱入口，按库存和钥匙限制数量；等待回执后继续，失败停止，阻止原生右键重复开一个。独立开关默认关闭，沿用已保存的选择。",
        "公会信用点：增加仓库可兑换前 N 名，与全材料榜共用数量设置；兑换窗口可按当前批次数将材料缺口加入购物车。",
        "跨站与备份：正式站和 cn 站共享持久化数据，测试服独立；按记录合并，保留冲突副本和删除记录。统一备份包含设置、购物计划和历史，兼容旧资产备份。",
        "显示与偏好：行动队列自适应宽度；聊天字号 80%–160% 同步调整消息、人物名字、时间戳、频道和输入框，仅影响聊天区域。每日盈亏的七类勾选项统一为资产中心风格的紧凑控件，适配深浅主题和窄屏；记住铁牛选择，并显示具体等待原因。",
        "版本与公告：26.4.18 为重要更新，更新提醒门槛同步提升；中英文公告按功能分类列出变化，便于逐项查看。",
      ]),
      en: Object.freeze([
        "Performance: Fixed severe stalls caused by shared storage and guild XP history. History is saved per member, reads and writes are batched, unchanged data is reused, and initial migration yields between batches. Language caches and migration markers stay local.",
        "Inventory: Updated All, Favorites, category tabs and search results. Tab changes restore value badges and sorting, favorites stay pinned, and locked items remain included in assets.",
        "Market calculations: Standard tax is now 4%; cowbell bags remain at 18%. Updated normal and enhanced-item price increments and fixed locale-specific decimal and grouping separators.",
        "Tasks: Fixed production and combat task return, returning after disabling it, order changes with auto-sort off, and stale reroll artwork. Train controls appear only beside an available Go to button.",
        "Cart and filters: Next cycles in cart order, distinguishes enhancement levels and handles deletion, reordering and rapid clicks. Market filters apply independently and immediately; disabling them restores hidden items.",
        "Production planning: Plans pool material demand and deduct shared inventory once. Repeated additions are idempotent and manual quantities are preserved. Added house-goal deletion in step two, the ordinary Marksman Bracers crafting chain and single-stop plans.",
        "Equipment and XP: Charms and other equipment show actual requirement levels. Fixed stale experience and duration when reusing action panels, and XP estimates affected by localized number formats.",
        "Loot: Open all now uses right-click on the selected inventory loot and the native opening handler, limited by stock and keys. Further batches wait for receipts; failures stop the operation, and the native single-open action is suppressed. The separate setting is off by default and preserves saved choices.",
        "Guild credits: Added the top N exchangeable materials already in storage, sharing the all-material ranking limit. Exchange dialogs can add material shortages to the cart for the currently selected batch count.",
        "Cross-site data and backups: Live and CN share persistent data; test remains separate. Records merge with recoverable conflicts and deletion markers. Unified backups contain settings, shopping plans and history, with legacy asset backup support.",
        "Display and preferences: The action queue adapts its width. Chat font sizing from 80% to 160% now includes messages, player names, timestamps, channels and input within chat only. Daily P/L uses compact seven-category controls matching the Asset Center, including dark/light themes and narrow screens. Iron Cow choices are remembered, and waiting states explain missing dependencies.",
        "Version and announcements: 26.4.18 is an important update with a matching notification threshold. Chinese and English announcements now list changes by feature for easier review.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.17",
    version: "26.4.17",
    publishedAt: "2026-08-28",
    title: Object.freeze({
      zh: "26.4.17 更新公告",
      en: "Version 26.4.17 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "战斗 Buff/Debuff 改为图标内数字倒计时，每秒原位更新；点击玩家 Buff 条会在 Buff 图标、该角色 DPS 和该角色 HPS 三种内容间原位循环，不会改变或打开主统计面板。命中率玩家标签和主名单刷新会保留滚动位置，不再查看第 4、5 名时回弹。",
        "任务卡的地牢标识已从怪物背景拆到右上角独立小图标，并新增默认开启的从属设置；任务刷新会在服务端任务 ID、标题与进度稳定后再替换图标，点击牛铃或金币确认后即使支付选项仍展开也会立即解除过渡保护，避免第一次仍显示旧图。",
        "库存资产继续按角色与环境冻结快照；普通消息在同版本摘要已挂载时不再排队计算、扫描分类或重建 DOM，原生库存重建只挂回缓存。总资产“炫耀”已移到“刷新价值”旁边。",
        "生产升级配方会在原生“升级自”区域直接显示与材料行一致的“缺/余”徽章，不再把升级底材信息单独放在面板底部。购物车设置只同步现有控件，不再因后台消息重建整个页面；安全余量下拉菜单也提高了文字对比度。",
        "公会成员表只保留可排序的 24 小时 XP/h 与相对速率条，并继续由“成员经验速率”设置独立控制；成员表采用适中的紧凑宽度，移除成员、职务、活动与状态之间的大块空白，同时避免桌面端出现横向拖动，表头、XP 数字和速率条保持整齐对齐；公会总览趋势和排行榜不受影响。",
        "修复放弃任务进入二次确认、取消确认或真正删除期间任务卡片顺序跳动的问题；即使游戏暂时移除标题、进度和内联顺序，MWITools 也会按已保存的卡槽保持当前排列。",
        "优化排行榜名次徽章刷新、布局与发光性能：公会成员徽章改为紧跟姓名右侧，不再另占一行；徽章统一复用游戏资源注册表，不再为每个徽章扫描全页 SVG；发光效果改用不触发布局的合成位移并按徽章错峰播放；页面观察器只响应角色名、资料区和排行榜表格变化，忽略动画、进度与自身徽章写入，减少徽章较多时的降速和卡顿。",
        "总资产与各分项的“炫耀”文案已全部换成 2024–2026 高热网络梗；中英文上涨、下跌和持平分别使用不同梗主题，总资产与分项也采用不同改编，减少正负翻面和重复句式，同时保留对比周期、金额、比例与当前价值。",
        "修复点击战斗 Buff/Debuff 状态条时事件继续传到角色卡、误打开游戏原生“交战信息”弹窗的问题；玩家 Buff 条现在按 Buff → DPS → HPS → Buff 在本栏循环，完全不联动主统计面板，相关功能关闭时点击也不会打开角色详情。命中率面板的命中与闪避等级改为最多显示两位小数。",
        "26.4.17 已标记为重要更新；旧版本玩家会收到顶部更新提醒，以获取新的资产炫耀文案、战斗状态条点击修复和更易读的命中率数据。",
      ]),
      en: Object.freeze([
        "Battle Buffs and Debuffs now use an in-icon numeric countdown updated in place each second. Clicking a player Buff bar cycles locally through Buff icons, that player's DPS, and that player's HPS without changing or opening the main meter. Accuracy player tabs and primary lists preserve their scroll positions during live updates.",
        "Dungeon markers are now separate compact badges in the task card's top-right, with a new default-on child setting. Rerolled artwork waits for the server task ID, title, and progress to settle, and confirming either payment option now releases the transition guard immediately even while the choices remain open, preventing the previous icon from surviving the first refresh.",
        "Inventory assets remain frozen per character and environment. Ordinary messages no longer queue calculations, scan categories, or rebuild DOM when the same summary version is already mounted; replaced native inventory nodes only remount cached results. The total-asset Flex button now sits beside Refresh values.",
        "Production upgrade recipes now place a matching Need/Spare badge directly in the native Upgrade from area instead of showing the upgrade-item status separately at the bottom. Shopping-cart settings synchronize existing controls instead of rebuilding the page on background messages, and safety-margin menu options now have readable contrast.",
        "Guild member tables now keep only the sortable 24-hour XP/h column and relative bar, still controlled independently by Member XP rates. The member table now uses a balanced compact width, removing large gaps between member, role, activity, and status without introducing desktop horizontal scrolling, while headers, XP values, and rate bars remain neatly aligned. Guild overview trends and leaderboard rates are unchanged.",
        "Fixed task cards jumping when an abandon confirmation opens, is cancelled, or completes. Even while the game temporarily removes the title, progress, and inline order, MWITools now preserves the current arrangement from its saved card slots.",
        "Optimized leaderboard badge refreshes, layout, and glow performance. Guild-member badges now sit immediately after the name instead of taking a separate row. Badges reuse the shared game-asset registry instead of scanning every SVG, glow effects use layout-free composited movement with staggered phases, and the page observer responds only to character names, profile areas, and leaderboard tables while ignoring animations, progress updates, and its own badge writes. This prevents slow, stuttering effects on badge-heavy pages.",
        "Every total-asset and component Flex message now uses a high-recognition 2024–2026 internet meme. Chinese and English rise, fall, and flat pools use distinct meme themes, and total versus component messages use different adaptations to avoid mirrored or repetitive lines while preserving the comparison period, amount, percentage, and current value.",
        "Fixed Battle Buff and Debuff bar clicks reaching the combat-unit card and opening the game's native combat details dialog. Player Buff bars now cycle locally through Buff → DPS → HPS → Buff without affecting the main meter, and never open unit details when the related feature is disabled. Accuracy and evasion ratings now show at most two decimal places in the accuracy panel.",
        "Version 26.4.17 is now marked as an important update. Players on older releases will see the top update prompt for the new asset Flex messages, the battle-status click fix, and more readable accuracy data.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.16",
    version: "26.4.16",
    publishedAt: "2026-08-20",
    title: Object.freeze({
      zh: "26.4.16 更新公告",
      en: "Version 26.4.16 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "修复任务首次刷新后图标仍停留在旧任务、地图编号独立开关不生效的问题；火车规划现在会核对真实升级链，光辉袍服与烈焰袍服等平行分支不再误合并。",
        "DPS 命中率改为保存全队与怪物面板快照后计算理论命中率；五人队每位玩家都有独立子标签，每只怪物显示命中等级、闪避等级与结果，旧实战次数不会冒充理论数据。",
        "市场主接口失败时会自动切换到 q7.nainai.eu.org 备用接口，再按过期缓存与内置备份降级。新增默认关闭的“任务代币计入资产”开关，可独立控制资产、历史和价值排序。",
        "每次真正打开生产制作页都会静默刷新一次仓库，首次取数失败会自动重试，手动刷新仍保留提示。公会信誉兑换同时显示物品数量、信用点数和每点成本。",
        "新增铁牛排行榜支持；铁牛榜现在会显示与标准榜相同样式的名次徽章和对应经验/小时。",
        "修复多个任务同时停留在刷新选择时锁定状态互相串联的问题，每个任务的牛铃和金币选择现在只跟随自身分类。战斗 Buff/Debuff 状态栏改为超过三个图标后单行循环滚动且不再显示折叠开关；包括花粉在内的全部持续型 Debuff 都会按实际受影响单位显示，不再错误挂在施放者头上。",
        "补全正式服、测试服和国服域名的脚本连接权限，避免相关请求被脚本管理器拦截。",
        "目标等级、生产耗时和市场数值现在会同时兼容逗号与小数点互换及混合千位格式，修复英文界面把“90,3 XP”误读为“903 XP”、导致升级时间严重偏短的问题。",
        "手动编辑的资产历史不再被自动快照或其他页面的旧数据覆盖；写入失败会明确提示并回滚，库存总资产旁的昨日浮动也会在历史变化后立即稳定刷新。",
        "DPS 工具统一更名为 MWI DPS Tracker，历史缓存限制为 1 MB，超限时从最早记录开始清理，避免长期使用持续占用浏览器存储。",
        "修复已执行过的无限任务被移到队列后方时错误显示为 0 秒的问题；购物车市场高亮改为精确匹配，咖啡、茶等物品不再误标记带前缀的其他变体。",
        "盈亏的装备、库存、订单、房屋、技能、不可交易代币和神龛分项现在都可以点击炫耀；会按真实对比天数、当前价值、涨跌额和比例，随机生成上涨、下跌或持平的中文战报。",
        "26.4.16 已标记为重要更新；旧版本玩家会收到顶部更新提醒，以获得铁牛排行榜、任务与战斗修复、市场备用接口、资产和生产等完整改进。",
      ]),
      en: Object.freeze([
        "Fixed task artwork remaining on the previous task after the first reroll and fixed the independent map-number switch. Train planning now validates real upgrade chains, so parallel branches such as Radiant Robes and Flame Robes are no longer merged incorrectly.",
        "DPS accuracy now uses saved panel snapshots for the full party and monsters to calculate theoretical hit chance. Every member of a five-player party has a subtab, each monster shows accuracy, evasion, and the result, and legacy observed attempts are never presented as theoretical data.",
        "Marketplace requests automatically fall back to q7.nainai.eu.org when the primary endpoint fails, followed by stale cache and the built-in backup. A new Task Tokens in assets switch defaults off and independently controls assets, history, and value sorting.",
        "Opening a production page now silently refreshes inventory once, retries automatically when the first snapshot is unavailable, and keeps manual refresh notifications. Guild reputation exchanges now show the item quantity, credit-point return, and cost per point together.",
        "Added Iron Cow leaderboard support. Iron Cow rankings now show the same badge styles as Standard rankings together with the corresponding XP/hour data.",
        "Fixed lock state leaking between several tasks whose reroll choices were open at the same time; each task's Cowbell and coin choices now follow only its own category. Battle Buff/Debuff bars now loop left in a single row after the third icon with no expand toggle, and every persistent Debuff, including Toxic Pollen, follows the affected unit instead of appearing above the caster.",
        "Added script connection permissions for the live, test, and China game domains so related requests are not blocked by userscript managers.",
        "Target-level estimates, production durations, and market values now accept swapped comma/period decimals and mixed grouping formats. This fixes English panels reading “90,3 XP” as “903 XP” and severely underestimating level-up time.",
        "Manually edited asset history is no longer overwritten by automatic snapshots or stale data from another page. Failed writes now report and roll back, and the yesterday change beside Total assets refreshes immediately when history changes.",
        "The DPS tool is now branded MWI DPS Tracker throughout. Its history cache is capped at 1 MB and removes the oldest records first, preventing browser storage from growing indefinitely.",
        "Fixed progressed infinite actions showing as zero seconds after being moved behind another queue item. Shopping highlights now use exact item matching, so coffee, tea, and similar items no longer mark prefixed variants.",
        "Equipment, Inventory, Market listings, Houses, Abilities, Non-tradable tokens, and Shrine rows in P/L can now be clicked to flex. Each creates a randomized English rise, fall, or flat report using the real comparison period, current value, amount, and percentage.",
        "Version 26.4.16 is now marked as an important update. Players on older releases will see the top update prompt for Iron Cow rankings, task and battle fixes, marketplace fallback, asset improvements, Production updates, and the rest of this release.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.15",
    version: "26.4.15",
    publishedAt: "2026-08-17",
    title: Object.freeze({
      zh: "26.4.15 更新公告",
      en: "Version 26.4.15 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "修复部分玩家的任务模块因共享页面观察配置不一致而无法启动的问题；任务火车规划、新任务标记、任务自动返回与任务筛选现在可同时正常启用。",
      ]),
      en: Object.freeze([
        "Fixed task modules failing to start for some players because shared page-observer settings did not match. Task train planning, New badges, automatic task return, and task filters can now be enabled together normally.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.14",
    version: "26.4.14",
    publishedAt: "2026-08-16",
    title: Object.freeze({
      zh: "26.4.14 更新公告",
      en: "Version 26.4.14 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "战斗与生活着装评分现在会分别计入当前公会全部战斗神龛和生活神龛的累计升级价值；查看他人资料时会使用对方公开的神龛等级，缺少公会数据时显示横线且不影响其余评分。",
        "地牢宝箱与精炼宝箱的库存估值和开箱期望现在都会同时扣除宝箱开启钥匙与对应地牢门票钥匙；开箱面板会分别展示两项成本，普通无门票宝箱不受影响。",
        "修复强化披风与其他背部装备时未比较贤者之镜方案的问题；包括精炼 +14 在内的强化成本现在会保留保护之镜作为普通保护材料，同时完整比较贤者之镜合成方案并选择总成本更低的路线。",
        "完整队列的耗时与完成时间不再依赖市场悬浮价格；队列重建、无限动作和缺少投影时会自动重试或显示明确原因。普通战斗任务会按目标怪物合并，任务“新”标记只跟随真正新增的任务。",
        "盈亏摘要新增流动资产与非流动资产盈亏，库存总资产会在有昨日记录时显示今日盈亏；公会贡献表会把统计列统一排在试炼层数等原生列之后，横向滚动和闲置人数判断也已修复。",
        "制造面板在打开配装下拉、切换配装或延迟重建后会恢复制造链、计划、缺料、生产摘要和快捷输入等模块；即使游戏只移除其中一张卡片也会自动补回。设置中新增自定义快捷小时与次数，并修复逗号小数及不同千位分隔格式造成的耗时误读。",
        "购物清单较长时，修改数量、删除或打开商品会保持当前滚动位置；商品弹窗打开后可直接切换其他购物项，也可从购物清单或商品导航删除当前项并自动前往下一项。",
        "中国服同时兼容有无 www 的访问地址，市场接口统一使用无 www 端点；关闭 MWITools 任务功能时不再提示 TaskManager 冲突，也可按脚本永久静默并在设置中恢复提醒。",
        "左侧利润网入口现在会注明包含强化模拟，并移除重复的插件设置入口；任务图片会在多次刷新时保持稳定，也修复了与 Ranged Way Idle 同时使用时便宜刷新选项可能错误卡死的问题。",
        "任务筛选按钮现在可用鼠标或触屏长按 1 秒分别锁定；命中锁定类型的任务会让两种刷新选项变灰并显示锁图标。筛选中刷新出的卡片即使改变类型也会保留到重新进入任务页；确认刷新后即使支付选项仍停留在卡片上，任务图片也会立即跟随新任务更新，不再需要点击返回，游戏只更新标题文字节点的情况也能正确同步。关闭任务统计筛选栏会清除已有锁定。锁定只显示小锁，不会改变筛选高亮，再次长按解锁后小锁会立即消失。长按进度会在按住 0.5 秒后才开始显示，满 1 秒才切换锁定；普通短按会立即切换并高亮筛选，刷新确认层打开时锁图标和筛选高亮也会即时同步。",
        "26.4.14 现已标记为重要更新；旧版本玩家会收到顶部更新提示，以获得任务筛选长按锁定、刷新卡片保留和任务图片即时同步等改进。",
      ]),
      en: Object.freeze([
        "Combat and Skilling Gear Scores now include the cumulative upgrade value of every matching guild shrine. Shared profiles use that player's public shrine levels, while missing guild data shows a dash without affecting the remaining score.",
        "Inventory valuations and opening estimates for dungeon and refinement chests now deduct both the chest key and the matching dungeon entry key. The opening panel shows the two costs separately, while ordinary chests without entry keys are unchanged.",
        "Fixed Philosopher's Mirror plans being skipped for enhanced capes and other back equipment. Enhancement costs, including refined +14 items, now keep Mirrors of Protection for regular protection while comparing the full Philosopher's Mirror synthesis route and selecting the lower total cost.",
        "Full-queue duration and completion estimates no longer depend on hover prices. Queue rebuilds now retry, while infinite actions and missing projections show an explicit reason. Regular combat tasks merge by target monster, and New badges follow only genuinely added task IDs.",
        "The P/L summary now includes liquid and non-current asset profit, and Inventory shows today's P/L beside total assets when a prior-day record exists. Guild contribution statistics now stay after native columns such as Trial Level, while horizontal scrolling and idle-member detection have also been fixed.",
        "Manufacturing chains, plans, shortages, production summaries, targets, and quick inputs now recover after opening the loadout picker, switching loadouts, or delayed panel rebuilds, even when the game removes only one extension card. Settings add custom quick-hour and quick-count presets, and duration parsing now supports comma decimals and mixed thousands separators.",
        "Long shopping lists now keep their scroll position when quantities change, items are removed, or products are opened. While a product modal is open, another shopping item can be opened directly, and the current item can be removed from either the cart or product navigation before advancing automatically.",
        "China servers now support both www and bare hostnames while using the bare-host market endpoint. TaskManager warnings are silent when MWITools task features are off, and individual conflicts can be muted permanently and restored from Settings.",
        "The sidebar profit-site shortcut now notes that it includes an enhancement simulator, and the redundant script-settings shortcut has been removed. Task artwork stays stable through repeated rerolls, and cheaper reroll options no longer become incorrectly stuck when Ranged Way Idle is also enabled.",
        "Task filter buttons can now be locked individually with a one-second mouse or touch hold. Tasks matching a locked type gray out both reroll choices and show lock icons. Cards rerolled while filtering remain visible even if their type changes until the task page is re-entered. Once a reroll is confirmed, its artwork follows the new task immediately even while the payment choices remain on the card, without requiring Back navigation; title-text-only game updates are synchronized as well. Disabling task statistics filters clears existing locks. Locking only shows the small padlock without changing filter highlighting, and another one-second hold unlocks it and removes the padlock immediately. Hold progress now appears only after a 0.5-second grace period and toggles the lock at one second; ordinary taps immediately toggle and highlight filters, while lock icons and filter highlighting stay synchronized even when the reroll confirmation is open.",
        "Version 26.4.14 is now marked as an important update. Players on older releases will see the top update prompt for long-press task-filter locks, rerolled-card retention, immediate task-artwork synchronization, and the other improvements in this release.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.13",
    version: "26.4.13",
    publishedAt: "2026-08-15",
    title: Object.freeze({
      zh: "26.4.13 更新公告",
      en: "Version 26.4.13 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "修复制作界面查看升级耗时时，目标等级在自动填写生产次数并触发界面刷新后回到当前等级 +1 的问题；例如从 130 级查看升到 135 级时，刷新后会继续保留 135 级及对应估算。",
      ]),
      en: Object.freeze([
        "Fixed the target level in production upgrade-time estimates resetting to current level +1 after autofilling the action count refreshed the panel. For example, estimating level 130 to 135 now keeps level 135 and its estimate after the refresh.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.12",
    version: "26.4.12",
    publishedAt: "2026-08-15",
    title: Object.freeze({
      zh: "26.4.12 更新公告",
      en: "Version 26.4.12 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "修复金币未计入库存价值的问题；金币现在固定按 1:1 计入库存、货币分类和总资产，不再受市场行情快照是否包含金币影响。以月神之蝶等星球 BOSS 怪物为目标的任务从任务页前往时，也会按官方 BOSS 刷新数据自动换算战斗次数，例如剩余 4 只且每 10 场出现一只时会填写 40 次；普通怪物与地牢任务保持原数量。",
        "修复眼球怪、灵魂猎手等同时出现在多个地牢的战斗任务只显示首个地牢的问题；怪物任务现在会完整显示官方刷怪数据中的全部匹配地牢，明确以地牢为目标的任务仍只显示自身地牢。",
        "战斗人物卡现在会预留一行固定 Buff 区域，Buff 增减不再因换行让卡片跳动；每张卡可独立展开为两行，更多 Buff 会在框内滚动，展开状态会跨战斗与刷新保留。",
        "右上角快捷设置现在会记住上次浏览到的滚动位置，关闭后重新打开或刷新页面都可从原处继续查看。",
        "修复购物车有商品时从“设置”切回“清单”会让清单跑到设置内容下方的问题；页签切换现在会正确移除上一页内容，同时保留清单内部更新时的稳定显示。",
        "修复与 Ranged Way Idle 等持续观察市场界面的脚本同时使用时，打开市场后购物车和采购导航图标反复闪烁、无法点击的问题；未变化的物品图标与导航按钮现在会保持原节点，不再被外部界面刷新反复替换。",
        "生产详情右上角新增手动“更新仓库”按钮，会直接读取游戏当前仓库，并按最新库存重算生产余缺与购物车中的项目采购缺口；手工购物数量保持不变，常备阈值、项目占用和已计算规划也会收到库存更新，避免材料已消耗后仍显示旧余量。按钮固定在生产弹窗边框内，不会下推页面或改变弹窗原有的悬浮定位；游戏弹窗没有自带定位基准时也会正确显示，持续重绘时会保留该定位基准，不再与页面右上角来回切换闪烁。按钮仅在生产与强化详情中显示，战斗怪物面板不会再误显示。",
        "修复自托管更新文件已经上传并成功请求 CDN 缓存刷新后，发布任务仍因无权查询刷新进度而误报失败的问题；发布流程会继续校验产物并请求缓存刷新，但不再依赖额外的刷新状态读取权限。",
      ]),
      en: Object.freeze([
        "Fixed coins being omitted from inventory value. Coins now always count 1:1 toward inventory, the currency category, and total assets regardless of whether the market snapshot contains a coin record. Going to a task targeting a planet boss monster such as Luna Butterfly now also converts the remaining bosses through the official boss spawn data—for example, four remaining bosses that spawn every ten battles fill in 40 actions—while regular monsters and dungeon task counts stay unchanged.",
        "Fixed combat tasks for Eye, Soul Hunter, and other monsters found in multiple dungeons showing only the first dungeon. Monster tasks now show every matching dungeon in the official spawn data, while tasks explicitly targeting a dungeon still show only that dungeon.",
        "Combat unit cards now reserve one fixed row for buffs, so adding or removing buffs no longer makes cards jump when icons wrap. Each card can expand independently to two rows, additional buffs scroll inside the box, and expansion choices persist across battles and reloads.",
        "The top-right quick settings now remember the last scroll position, so reopening the panel or refreshing the page resumes where you left off.",
        "Fixed shopping-list rows appearing below the Settings content when returning to the Cart tab with existing items. Switching tabs now removes the previous view correctly while keeping in-tab cart updates stable.",
        "Fixed shopping-cart and procurement navigation icons flickering and becoming unclickable after opening the marketplace alongside scripts such as Ranged Way Idle. Unchanged item icons and navigation buttons now stay mounted instead of being repeatedly replaced by external UI refreshes.",
        "Added a manual Refresh inventory button in the top-right of production details. It reads the game's current inventory and recalculates production shortages plus project-sourced cart quantities; manual cart quantities stay intact, while restock thresholds, project reservations, and calculated Planning are notified of the new inventory so consumed materials no longer leave stale spare counts. The button stays inside the production dialog border without pushing the page down or changing the dialog's floating position. When the dialog has no positioning context, that context now remains stable across continuous redraws so the button no longer jumps back and forth to the page's top-right corner. It appears only in production and enhancing details, never in combat monster panels.",
        "Fixed self-hosted publishing being reported as failed after update files were uploaded and CDN invalidation was successfully requested, solely because the workflow could not query invalidation progress. Distribution artifacts remain validated and cache invalidation is still requested without requiring the additional status-read permission.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.11",
    version: "26.4.11",
    publishedAt: "2026-08-14",
    title: Object.freeze({
      zh: "26.4.11 重要更新公告",
      en: "Important version 26.4.11 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "优化库存首次打开和切换性能：强化装备会复用相同的概率方案，制作、精炼与商店来源改为按目标物品查找，并减少汇总和排序控件的首屏样式计算；总资产、分类价值和排序仍会同步完整显示。",
        "修复手机端开启“规划”后角色页明显卡顿、规划界面可能迟迟无法加载的问题；规划编辑器现在只在首次点开时构建，响应式布局切换不会反复创建隐藏界面，生产目标也改为按产物索引查找并可在角色数据加载期间正常识别。",
        "新增游戏原生小紫牛风格的性能初始化引导，新装与升级后可先选择生活、战斗或平衡用途，再使用流畅优先、标准、完整功能或分组自定义档位；手机与触屏设备默认推荐流畅优先，桌面默认推荐标准。引导会一次性设置 DPS、Buff 倒计时、任务与资产、公会增强、装饰动画、DPS 趋势图和 1/2 秒刷新节奏，利润等复杂悬浮计算仍统一使用按键或长按触发；左上角总进度会在自定义流程中显示当前步数，应用配置后自动刷新页面。可在通用设置顶部查看当前配置并随时重新开始，取消不会覆盖已有选择。首次启动会先保留消息与数据核心，确认配置后才启动可选功能，避免升级时先全量初始化造成卡顿。",
        "检测到铁牛或旧铁牛角色时，现在会自动开启铁牛模式适配，隐藏该模式不可用的市场价格、交易利润与市场采购操作；切回普通角色时这些功能仍会正常显示。",
        "库存排序旁恢复“刷新价值”按钮，可在需要时主动生成新资产快照，同时保留当前排序与摘要展开状态；购物清单新增鼠标和触屏拖动排序并按角色、服务器保存，清单行与“清空未收藏”按钮也会在库存和价格更新时保持稳定，不再反复重建闪烁。",
        "强化行动的剩余时间改为原位更新，并会在原生强化数量文字短暂缺失时沿用同一行动最后一次有效数量，不再闪成无限或消失。本次生产总耗时已移到数量、无限与最大控制右侧，以无边框的“耗时”文字显示；购物车与生产摘要的英文界面也改用更清晰的系统字体。",
        "行动队列更新现在按行动 ID 合并、去重并按真实序号排序，上下重排后会在已打开的队列内立即刷新耗时。遇到无限行动时保留此前可达的有限总时长并显示“有限时长 + ∞”，无限后的行动不再计算或残留旧时间；队列关闭后会立即停止相关观察与延迟校验。",
        "重复插件提醒新增 MWI TaskManager 识别，仅在任务排序标记与其专用任务、行动、战斗或副本标记组合出现时提示，避免单个通用页面标记造成误报。",
        "通用设置新增“悬浮窗口字号”，可在标准、较大和最大三档之间即时切换生产利润、宝箱估值与强化成本窗口的文字大小；只更新悬浮层样式，不影响游戏原生提示和页面布局。",
        "修复资产中心在强化等高频资产更新期间反复重建当前页面，导致按钮无法点击、图表悬浮提示消失的问题；打开期间现在保持按钮和画布节点稳定，只原位更新顶部资产数字。",
        "优化手机端资产中心的图表生命周期：隐藏的盈亏页不再持续重建图表，打开资产中心时会先释放底层画布，离开资产页后也会立即停止图表工作，避免游戏持续卡顿。",
        "修复 DPS 职业可能长期沿用旧自动缓存的问题；本场明确的武器与近战、魔法战斗属性现在会纠正旧结果，手动指定仍保持最高优先级，只有无法仅凭攻速可靠区分的弓弩继续保留已有精确装备识别。",
        "DPS 面板新增使用“稳定射击”图标的实时命中率排行，可查看每位玩家的可靠直伤命中数与出手数；悬停玩家行可查看对各怪物的命中率。统计会保存到新战斗历史，并排除辅助、持续伤害、反伤与无法归属的同帧结算，避免显示误导数字。",
        "修复 DPS 标题栏在游戏图集尚未加载时永久缺失大部分图标的问题；伤害、恢复、承伤、命中率、历史与设置的官方图标会在资源就绪后自动补回，并兼容游戏调整后的图集路径。",
        "修复角色初始化或重新连接时生产缺料提示可能先读取旧库存的问题；现在直接使用本次角色消息中的完整库存建立快照，避免材料充足却被误报缺少。",
        "恢复发布脚本原有的可读构建，并改为压缩内置备用行情数据，使脚本保持在 Greasy Fork 大小上限以内；备用行情仅在网络行情与缓存均不可用时解压一次，不增加外部 CDN 依赖。",
        "游戏物品、行动、怪物、技能、副本与 Buff 现在直接使用当前游戏版本的官方客户端数据和当前语言资源，覆盖全部九种游戏语言；已移除内置旧中文实体表、固定副本名单、漂移的技能时长和带构建哈希的图标地址。数据在启动时从游戏本地缓存读取一次并按版本保存语言资源，不轮询服务器、不预载其他语言，也不会新增游戏数据网络请求。",
        "修复部分浏览器在资产快照刷新或切换角色页面时抛出 contains 权限错误、导致资产图表刷新失败的问题；图表现在只会在画布仍连接页面时绘制，并会安全处理游戏界面重建。",
        "修复打开角色页“盈亏”后隐藏状态监听与图表重建相互触发、导致单核 CPU 持续占满的问题；盈亏页现在会在界面稳定后停止工作，行动、公会、任务、角色页与顶部入口也会共享重复的页面观察，降低默认运行开销。",
        "恢复任务页地牢筛选按钮的官方图标；即使当前页面尚未加载行动图集，也会从游戏资源清单补全图集地址并自动替换菱形占位符。属于地牢的怪物任务卡现在也会在怪物图旁显示所有匹配地牢的同尺寸图标。",
        "恢复食物与饮品的回复性价比悬浮提示，可按市场价值查看回复 100 血或蓝所需金币；设置中的“消耗品性价比”默认开启，不再显示旧版的每分钟回复和理论每日用量。",
        "优化任务页打开速度：官方名称回退和图集地址现在按当前游戏数据复用，旧地图序号会直接沿用任务分类结果，避免每张任务卡重复扫描整套实体数据和全页图标。",
        "DPS 命中率悬浮明细现在会在怪物名称前显示对应的官方怪物图标，多个目标更容易快速区分。",
        "新增自托管更新源发布流程；发布前会校验脚本、元数据、版本和更新地址，并在 CDN 缓存刷新完成后再确认成功，避免损坏的更新文件或旧脚本被发布。",
      ]),
      en: Object.freeze([
        "Improved first-open and switching performance for Inventory: enhanced equipment now reuses matching probability plans, production, refining, and shop sources are looked up by target item, and the summary and sorting controls do less first-frame style work. Total assets, category values, and sorting still appear synchronously and in full.",
        "Fixed severe character-page lag and Planning sometimes failing to load on mobile while the feature was enabled. The Planning editor is now built only when first opened, responsive layout switches no longer recreate a hidden editor, and production targets use an output index so they remain discoverable while character data is loading.",
        "Added a native Purple Cow-style performance setup for fresh installs and upgrades. Choose Skilling, Combat, or Balanced, then Smooth, Standard, Full features, or grouped Custom settings; phones and touch devices recommend Smooth while desktop recommends Standard. The guide atomically configures DPS, buff countdowns, tasks and assets, guild enhancements, decorative motion, DPS graphs, and one- or two-second refresh cadence, while detailed profit calculations continue to require a held key or long press. An overall progress bar in the upper-left tracks custom steps, and applying the profile now refreshes the page automatically. General settings show the active profile and can restart the guide without changing anything when cancelled. Startup keeps message and data services available but waits to initialize optional features until the profile is confirmed, avoiding an all-features-first upgrade spike.",
        "Detecting an Iron Cow or Legacy Iron Cow character now automatically enables Iron Cow adaptation, hiding marketplace prices, trading profit, and marketplace procurement actions that are unavailable in those modes; these features remain visible after switching back to a standard character.",
        "A Refresh values button has returned beside Inventory sorting, letting players create a fresh asset snapshot on demand while preserving the selected sort and expanded summary. Shopping-list rows can now be reordered with mouse or touch and persist per character and server; keyed rows and the Clear unfavorited button also stay mounted during inventory and price updates instead of being rebuilt and flickering.",
        "Enhancement remaining time now updates in place and keeps the last valid native quantity for the same action when that text briefly disappears, preventing the estimate from flashing to infinity or vanishing. Production duration now appears as unboxed Duration text to the right of the quantity, infinity, and Max controls, and English Shopping Cart and Production Summary surfaces use a clearer system UI font stack.",
        "Action updates now merge and deduplicate by action ID and sort by the authoritative ordinal, so moving actions up or down refreshes an open queue immediately. The queue keeps every reachable finite duration before the first infinite action and displays “finite duration + ∞”; actions after infinity are not calculated and stale timing is removed. Queue observers and transition checks stop as soon as the menu or feature closes.",
        "Duplicate-script warnings now recognize MWI TaskManager only when its task-sort marker appears together with its task, action, combat, or dungeon markers, avoiding false positives from a single generic page ID.",
        "General settings now include Tooltip panel font size, with Standard, Large, and Largest options that update production profit, loot valuation, and enhancement cost text immediately. Only the floating panel styles change, leaving native game tooltips and page layout untouched.",
        "Fixed Asset Center repeatedly rebuilding the active page during high-frequency asset updates such as Enhancement, which made buttons unclickable and chart hover tooltips disappear. Open pages now keep their controls and canvas mounted while only the top asset figures update in place.",
        "Optimized Asset Center chart lifecycles on mobile: hidden P/L pages no longer rebuild charts, opening Asset Center releases the underlying canvas first, and leaving the asset page stops chart work immediately to prevent ongoing game lag.",
        "Fixed DPS roles remaining stuck on stale automatic classifications. Explicit current-battle weapon, melee, and magic evidence now corrects old results, manual choices remain highest priority, and existing exact equipment detection is preserved only when attack speed alone cannot reliably distinguish bows from crossbows.",
        "Added a live accuracy ranking to the DPS panel with the Steady Shot icon, showing each player's reliably resolved direct hits and attempts; hovering a player shows accuracy against each monster. New combat history retains these statistics, while support actions, damage-over-time ticks, reflected damage, and ambiguous simultaneous resolutions are excluded to avoid misleading results.",
        "Fixed most DPS title-bar icons remaining permanently missing when the game sprites had not loaded yet. The official damage, healing, damage-taken, accuracy, history, and settings icons now appear automatically once resources are ready and remain compatible with changed sprite paths.",
        "Fixed production shortage hints occasionally reading stale inventory during character initialization or reconnection. They now build their snapshot directly from the complete inventory in the current character message, preventing materials already owned from being reported as missing.",
        "Restored the original readable userscript build and compressed its embedded backup market data to stay within Greasy Fork's size limit. The backup is decompressed once only when both live and cached prices are unavailable, with no external CDN dependency added.",
        "Game items, actions, monsters, abilities, dungeons, and buffs now use official client data and the active locale resources for the current game version across all nine game languages. The bundled legacy Chinese entity table, fixed dungeon rosters, drifting ability durations, and build-hashed sprite URLs have been removed. Data is read once from the game's local cache at startup and locale resources are cached per version, without server polling, preloading other languages, or adding game-data network requests.",
        "Fixed some browsers throwing a contains permission error during asset snapshot refreshes or Character page switches, which could stop asset charts from refreshing. Charts now render only while their canvas remains connected and safely handle game UI rebuilds.",
        "Fixed the Character-page P/L view saturating one CPU core when hidden-state observation repeatedly triggered chart rebuilds. P/L now becomes idle once the UI settles, while action, guild, task, Character-page, and header features share duplicate page observers to reduce default runtime overhead.",
        "Restored the official icons on Task-page dungeon filters. When the current page has not loaded the action sprite yet, MWITools now completes its sprite registry from the game asset manifest and automatically replaces the diamond placeholders. Monster task cards now also show same-size icons for every matching dungeon beside the monster artwork.",
        "Restored recovery-efficiency details in food and drink tooltips, showing the market-value cost to restore 100 HP or MP. The Consumable efficiency setting is enabled by default without bringing back the old recovery-per-minute or theoretical daily-use figures.",
        "Improved Task-page opening speed by reusing official-name fallbacks and sprite locations for the current game data. Legacy zone labels now consume the existing task classification instead of rescanning every card, the full entity catalog, and page-wide icons.",
        "DPS accuracy details now show each monster's official icon beside its name, making multiple targets easier to distinguish at a glance.",
        "Added the self-hosted update-channel publishing flow. It validates the script, metadata, version, and update URLs before publishing, then waits for CDN cache invalidation before confirming success so broken update files or stale scripts are not released.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.9",
    version: "26.4.9",
    publishedAt: "2026-08-13",
    title: Object.freeze({
      zh: "26.4.9 更新公告",
      en: "Version 26.4.9 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "修复角色页“规划”标签被误认成游戏原生“配装”标签，导致点击后立即重建并关闭；“盈亏”和“规划”现在会稳定共存，点击后保持打开。",
        "“规划”已从采购抽屉移到角色页“盈亏”旁，并改用带游戏原生物品与房屋技能图标的稳定搜索选择器，数据刷新时不再反复重建输入区或让已打开的选择菜单消失；项目对应的采购项全部买完或清除后，项目也会自动删除。",
        "新增独立“规划”计算器，可按物品最终持有量与房屋目标等级递归汇总制作步骤和基础材料；采购抽屉原“计划”更名为“项目”，购物车会分别记录手工、项目与规划来源，多项目统一分配库存，项目完成或规划需求降低时释放数量会转为手工来源而不会静默删除。",
        "规划改为“选择目标 → 选择制作方式 → 基础材料清单”三步流程：第一次计算只展开可按房屋来源分别调整的全链条制作、单步制作或直接购买策略，第二次计算才生成清单；共享物品的混合策略不再污染展开项，房屋名称支持中文，目标行和英文策略开关也更加紧凑稳定。无变化的游戏数据不再清空第 2 步，返回目标页会保留已生成的制作方式；添加器开关在常用宽度保持同排并完整显示，英文购买策略精简为 Buy，最终清单数量改用向上取整的千分位整数。角色页观察与隐藏面板更新也已收窄，减少滚动和切页卡顿。",
        "排行榜徽章新增总等级、迷宫深度、智力、耐力和任务积分，并使用游戏原生图标；徽章名次不再显示 # 前缀，个人主页会在姓名下方完整展示全部徽章，其他位置只保留名次最靠前的三个，好友列表则保持在姓名右侧；前五名彩色徽章默认启用一秒横扫白光、一秒右上角呼吸闪光和三秒停顿循环，也可在设置中关闭。",
        "修复切换到技能页再返回库存后，战斗与生活着装评分、总资产可能被残留的隐藏状态遮住；摘要和排序栏现在始终跟随游戏原生库存面板显隐，即使复用旧节点或晚到回调再次写入隐藏状态也会保持可见。",
        "库存中的战斗着装评分、生活着装评分和总资产现在会在本次页面会话首次计算后保持不变；技能、装备、资产或市场数据变化只会恢复原有显示，游戏在切换技能后单独移除摘要时也会自动补回，刷新网页后才会重新计算。",
        "修复生产面板重建、存在嵌套容器或更换战斗技能后，目标等级和生产次数快捷输入不显示；插件现在会识别实际弹窗表单，并在技能数据与面板先后更新时稳定恢复整组生产扩展。",
        "生活装备提醒现在使用当前游戏的红色厨师帽标识；红色厨师帽、掌上监工、收藏家靴和附魔手套穿戴后都会计入生活着装评分。",
        "任务筛选现在默认全部未选并显示所有任务，选择多个专业、战斗或副本时按并集显示，副本也可独立筛选；新增一键重置筛选，桌面端全部筛选按钮保持同一行，移动端按空间换行。",
        "总等级下方的意见中心左侧新增快捷设置齿轮，可在随时打开的浮窗中搜索并调整完整 MWITools 设置；设置页与快捷浮窗共享相同状态并立即生效。",
        "顶部当前动作条和行动队列中的每项动作现在统一显示纯剩余时长与括号内的 24 小时制结束时间，不再显示剩余次数或多余文字标签；结束时间跨日时会用第二组括号标记 +1 天、+2 天等实际相隔天数，队列总时间也会显示最终结束时刻。",
        "修复游戏改用独立饮品栏消息后，本次生产摘要没有及时读取加工茶的问题；现在切换加工茶后会立即按实际加工率拆分原料与加工品产出，并同步更新产出数量和利润，其他生产规划也会使用最新饮品栏。",
        "26.4.9 已标记为重要更新；仍在使用旧版本的玩家会收到顶部更新提示，以便及时获得本次规划、任务筛选、快捷设置、时间显示及生产修复。",
        "修复前五名排行榜徽章的闪光设置在徽章已经显示后可能不立即刷新，并隔离相关回归验证，避免较慢环境把正常的延迟渲染误判为失败。",
        "修复手机端切换到响应式角色面板后“规划”标签仍留在隐藏桌面面板的问题；规划现在会精确跟随可见的手机页签栏，并继续显示在“盈亏”旁。设置中也新增默认开启的独立“规划计算器”开关，不再与购物车和采购功能共用开关。第 2、3 步计算现在只滚动规划面板内部，不再把游戏页面推高并露出底部空白。第 2 步还会锁定点击计算时的库存与项目占用快照，后续游戏数据更新不会再让结果闪现后消失，第 3 步也不会改用更新后的库存；只有重新计算第 2 步才会换用新库存。“所需”数量现在显示扣除快照库存后的实际制作缺口，不再误显示最终持有目标总量；基础材料的“已覆盖/还需”也只按实际库存判断，不再把购物车数量当成已经持有。物品耗尽时，即使游戏的零数量更新省略了原堆叠 ID，采购库存缓存也会正确移除旧条目，不再把已经用完的碎片或其他物品算作仍然持有。",
      ]),
      en: Object.freeze([
        "Fixed the character-page Planning tab being mistaken for the native Loadout tab, which rebuilt and closed it immediately after a click. P/L and Planning now coexist reliably and Planning stays open after selection.",
        "Planning has moved from the procurement drawer to a character tab beside P/L, with stable item and house pickers that use native game item and skill icons and no longer rebuild the input area or close an open menu during data refreshes. Projects are also removed automatically once all of their shopping rows are purchased or cleared.",
        "MWITools now includes an independent Planning calculator that recursively summarizes production steps and base materials from final item holdings and house-level targets. Procurement “Plans” are now “Projects”; manual, project, and planning cart sources are tracked separately, multiple projects share inventory allocation correctly, and quantities released by completed projects or reduced planning demand become manual instead of being silently removed.",
        "Planning now follows three explicit steps: choose targets, choose production methods, then calculate the base-material list. The first calculation only opens per-target Full chain, One step, or Buy decisions, while the second creates the list. Mixed shared items no longer contaminate expanded source policies, house names are localized in Chinese, and compact target rows and English policy controls fit more reliably. Unchanged game data no longer clears Step 2 when returning from the List; picker policy controls stay inline and fully visible at common widths, the English purchase option is shortened to Buy, and final-list quantities use comma-grouped integers rounded up to cover demand. Narrower character-page observation plus deferred hidden-panel updates also reduce scrolling and tab-switching stutter.",
        "Leaderboard badges now include Total Level, Labyrinth Depth, Intelligence, Stamina, and Task Points with native game icons. Badge ranks no longer show a # prefix, profiles show every badge on a second row below the name, other locations keep only the three best ranks, and friend-list badges stay beside the name. Top-five rainbow badges now enable a one-second white sweep, a one-second upper-right breathing glint, and a three-second pause by default, with an option to turn the effect off.",
        "Fixed combat and skilling gear scores and total assets being obscured by a stale hidden state after switching to Abilities and returning to Inventory. The summary and sorting bar now always follow the native Inventory panel, remaining visible even when a reused node or delayed callback writes another hidden state.",
        "Combat gear score, skilling gear score, and total assets in Inventory now stay fixed after their first calculation in the current page session. Ability, equipment, asset, and market updates only restore the existing display, including when the game removes the summary separately after an ability change; reloading the page recalculates it.",
        "Fixed target-level controls and production count shortcuts not appearing after production-panel rebuilds, nested containers, or combat ability changes. MWITools now identifies the actual modal form and reliably restores the full extension group when ability data and the panel update at different times.",
        "Skilling equipment reminders now use the current Red Culinary Hat identifier. Red Culinary Hat, Eye Watch, Collector's Boots, and Enchanted Gloves all contribute to skilling gear score while equipped.",
        "Task filters now start unselected while showing every task, combine selected professions, combat, and dungeons as a union, and let dungeon filters work independently. A one-click reset was added; desktop keeps every filter on one row while mobile wraps as needed.",
        "A quick-settings gear now sits to the left of the Feedback Center below Total Level, opening the complete searchable MWITools settings in an always-available popover. The settings page and quick panel share state and apply changes immediately.",
        "The top current-action bar and every action in the queue now share the same plain time-remaining and parenthesized 24-hour finish-time format, without remaining counts or extra text labels. A second parenthetical marker shows +1 day, +2 days, and so on after midnight, and the queue total now includes its final finish time.",
        "Fixed Production Summary not picking up Processing Tea after the game moved drink-slot changes to a dedicated message. Switching Processing Tea now immediately splits raw and processed output at the effective rate, updates quantities and profit, and keeps other production planning on the latest drink loadout.",
        "Version 26.4.9 is now marked as an important update. Players still on an older release will see the top update prompt so they can receive the new planner, task filters, quick settings, timing display, and production fixes.",
        "Fixed the top-five leaderboard badge glint setting not always refreshing badges that were already visible, and isolated its regression coverage so slower environments no longer mistake normal deferred rendering for a failure.",
        "Fixed Planning remaining attached to a hidden desktop character panel after mobile switched to its responsive panel. Planning now follows the visible mobile tab bar precisely and stays beside P/L. Settings also include a separate Planning calculator switch, enabled by default and independent from shopping cart and procurement features. Step 2 and Step 3 calculations now scroll only inside Planning, preventing the game page from jumping upward and exposing a blank strip. Step 2 also locks the inventory and project-reservation snapshot from the moment Calculate is clicked: later game updates no longer make the result flash and disappear, Step 3 does not switch to newer inventory, and only recalculating Step 2 captures a new snapshot. Required quantities now show the actual production shortage after snapshot inventory instead of the final holding target total; base-material Covered/Need status also reflects actual inventory without treating cart quantities as already owned. When a stack is depleted, the procurement inventory cache now removes its old entry even if the game's zero-count update omits the original stack ID, so consumed fragments and other items are no longer counted as still owned.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.8",
    version: "26.4.8",
    publishedAt: "2026-08-13",
    title: Object.freeze({
      zh: "26.4.8 更新公告",
      en: "Version 26.4.8 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "生产面板改用稳定挂载区：切换配装或游戏重建面板后，次数快捷输入、本次生产摘要、缺料提示和目标等级会自动恢复且不再重复；未填写数量与材料充足时也保持稳定占位，且不会再让弹窗持续变高，可在设置中隐藏仅材料充足的提示。",
        "本次生产摘要默认折叠，并可改为始终展开或关闭；新增三档 MWITools 字号，仅调整插件界面，改善生产、采购、库存价值、设置与利润详情中的小字阅读。",
        "总资产默认计入公会代币与奇幻、阴森、秘法、海盗地下城代币，并统一归入不可交易代币；设置中可关闭，当前资产、库存分类和后续历史快照会使用相同口径。",
        "普通物品悬浮窗新增效率与贪心两档生产总成本（含材料与茶饮），订单簿缺价时使用市场价值兜底，并提示自定义按键与移动端长按查看完整详情。",
        "装备分类恢复市场价值、出售价和收购价排序，并按强化等级与整堆数量显示价值角标；效率茶继续读取游戏 Buff 数据，回归验证基础效果为 +10%，数字 5 仅代表持续 5 分钟。",
        "降低手机端空闲、生产、市场和战斗统计的后台轮询与重复计算，修复反复打开行动队列后的内存占用增长，减少长时间挂机时的发热、耗电和卡顿。",
        "任务自动返回现在只恢复任务列表内部的滚动位置，并会等待列表布局稳定；新任务同时进入队列时不再把整个页面滚到空白区域。顶部当前动作时间也改为跟随游戏原生字号，并在可用空间不足时隐藏预计完成时间以保持紧凑。",
        "手机端长按打开生产收益、宝箱估值或强化成本后，松手及原生物品提示消失时详情会继续显示；点击详情内部可滚动或操作，只有点击窗口外才会关闭。",
        "制造和指定次数强化的多材料余缺提示改为固定四列逐行对齐，不再横向撑宽；物品价格会下移避开强化等级，同时保留原有文字样式。",
        "技能书计算器新增“加入购物车”，会自动扣除当前库存和购物车已有数量，只加入达到目标等级所需的净缺口。",
        "公会信用兑换推荐默认显示 3 个方案，并可在设置中通过下拉菜单自由选择显示 1–8 个；修改后已打开的推荐会立即更新。",
        "移动端意见中心压缩了表单和公告的空白，输入框会按内容与屏幕高度自适应；标题与三个页签保持可见，公告和表单改为弹窗正文内独立滚动。",
        "任务筛选移除不会出现的炼金与强化类型；桌面端会尽量将生活技能和战斗筛选排在同一行，空间不足时五个战斗按钮会整组换行，同时通过缓存任务解析与战斗索引降低大量任务时的卡顿。",
        "排行榜徽章改用游戏原生技能与名望图标，不再从 MWITools 排行榜服务器加载图标文件。",
        "公会成员与好友列表的排行榜徽章改为在名字下方紧凑排列，不再挤压或截断角色名；名字颜色设置中的角色预览也会显示对应徽章。",
        "修复重置任务后卡片被原地复用时，“前往”仍按旧任务计算合并数量；现在会根据当前卡片和最新任务数据重新汇总。",
        "战斗模拟器重新从最近一场战斗读取队友实际携带的食物和咖啡；尚未取得对应战斗数据时，组队导入也不再中断。",
        "修复中英文下顶部当前动作时间在窄窗口中与动作名称或排队按钮重叠；可用空间不足时会自动精简显示。",
        "修复刷新任务或页面时任务图标串位、被替换后消失，以及火车提示漂移并撑出横向滚动条；普通任务不再显示“无需火车”。",
        "修复开启任务战斗地图序号后，任务统计、筛选和背景图标整组不显示；任务身份匹配现在会忽略插件自身的“图N”标记，并能按目标怪物识别战斗任务。",
        "生产、全链条与火车现在统一读取当前茶饮、社区等行动增益和暴饮之囊；换茶后会即时重算，链条按实际产量规划，采集利润与队列耗时不再漏算社区速度。",
      ]),
      en: Object.freeze([
        "Production panels now use a stable mount area. Quick counts, production summary, shortage hints, and target level automatically return once a loadout switch or game render replaces the panel, without duplicates. Waiting and ready states keep their space stable without making the dialog grow continuously, with an option to hide only the ready hint.",
        "Production summary is collapsed by default and can be set to always expanded or off. Three MWITools font-size levels improve small text in production, procurement, inventory values, settings, and profit details without changing the game's native UI.",
        "Total assets now include Guild, Chimerical, Sinister, Enchanted, and Pirate Tokens by default under non-tradable tokens. The setting applies the same inclusion rule to current assets, inventory categories, and future history snapshots.",
        "Regular item tooltips now show Efficiency and Greedy total production costs including materials and drinks, fall back to market value when an order-book side is missing, and explain the custom-key or mobile long-press gesture for full details.",
        "Equipment categories once again support market-value, ask, and bid sorting with value badges based on enhancement and full stack count. Efficiency Tea remains driven by game Buff data, with regression coverage confirming +10% base effect while 5 only means five minutes of duration.",
        "Reduced background polling and repeated work across idle, production, market, and combat-stat views on mobile, and fixed memory growth after repeatedly opening the action queue to reduce heat, battery drain, and long-session stutter.",
        "Task auto-return now restores only the task list's internal scroll position and waits for its layout to settle, so a newly queued task no longer scrolls the whole page into a blank area. The top current-action time also follows the game's native font size and hides the finish time when space is tight to stay compact.",
        "On mobile, production profit, loot valuation, and enhancement cost details opened by a long press now remain visible after release or after the native item tooltip disappears. Taps and scrolling inside remain interactive, and only a tap outside closes the detail window.",
        "Multi-material shortage indicators in production and fixed-count enhancing now stay aligned in four explicit columns without widening the panel. Item prices move below enhancement levels while keeping their existing text style.",
        "The ability-book calculator now includes Add to cart and subtracts both current inventory and quantities already in the cart, adding only the net shortage needed for the target level.",
        "Guild Credit Exchange shows three recommendations by default, with a settings dropdown for choosing one through eight. Open recommendations update immediately when the value changes.",
        "The mobile Feedback Center now removes excess form and announcement spacing, and text boxes adapt to their content and screen height. The title and all three tabs stay visible while announcements and forms scroll independently inside the modal body.",
        "Task filters no longer include the unavailable Alchemy and Enhancing types. Desktop layouts keep profession and combat filters on one row when possible, move all five combat buttons together when space is tight, and reduce large-task-list lag through cached task parsing and combat indexes.",
        "Leaderboard badges now use the game's native skill and Fame icons instead of loading icon files from the MWITools leaderboard server.",
        "Leaderboard badges in guild member and friend lists now use a compact row below the name instead of squeezing or truncating it, and character previews in the name-color setting now show their badges too.",
        "Fixed Go still using stale merged counts when a rerolled task reused the same card. Merge totals are now recalculated from the current card and latest task data.",
        "Combat simulators once again read teammates' actual food and coffee from the latest battle. Group imports also no longer stop when matching battle data has not been captured yet.",
        "Fixed the top current-action timing overlapping the action name or queued-actions button in narrow windows in both Chinese and English. The summary now simplifies itself when space is limited.",
        'Fixed task icons moving to the wrong card or disappearing after task and page refreshes, along with train labels drifting and causing horizontal overflow. Ordinary tasks no longer show "No train needed."',
        'Fixed task statistics, filters, and background icons all disappearing when task combat-map numbers were enabled. Task identity matching now ignores MWITools\' own "Map N" labels and recognizes combat tasks by their target monsters.',
        "Production, full-chain planning, and trains now share the current drinks, community and other action buffs, and Guzzling Pouch effects. Drink changes recalculate immediately, chains use effective output, and gathering profit and queue timing no longer miss community speed.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.7",
    version: "26.4.7",
    publishedAt: "2026-08-13",
    title: Object.freeze({
      zh: "26.4.7 更新公告",
      en: "Version 26.4.7 update",
    }),
    body: Object.freeze({
      zh: Object.freeze([
        "修复移动浏览器工具栏变化后页面底部偶尔出现白条并整体上移；Sunny 强化倍数按钮现在可再次把对应期望次数的净缺料加入购物车。",
        "资产中心图例在实时资产刷新后继续保持隐藏或显示状态。",
        "修复九种官方语言下库存评分与总资产、当前行动倒计时、任务合并与自动返回、战斗每小时统计不显示或未生效的问题；装备分类也不再因语言不同参与库存排序。",
        "精炼背部装备加入购物清单时不再包含不可交易的原始背部物品；生产时长快捷按钮现在结合当前综合效率向上换算，避免队列早于所选时长结束。",
        "修复任务页重复出现多个规划火车、资产中心日期选择器被实时刷新关闭，以及强化当前行动条的剩余次数与预计完成时间偶尔不显示。",
        "意见审理台现在显示反馈者使用的 MWITools 版本；重大更新清单支持 GitHub 失败后从反馈服务器读取，并明确显示最新版本且每个版本最多提醒一次。",
        "移动端生产摘要改为紧凑双列，顶部行动条只保留剩余次数和时间并随内容收缩；桌面端继续显示预计完成时间。意见中心入口统一精简为单行 MWITools。",
        "DPS 面板改为每秒刷新一次，伤害、治疗和击杀仍按战斗消息实时累计；长时间离线或挂起后会直接快进时间桶，不再逐个循环补齐。",
        "任务卡的语义匹配与火车升级链改用索引，任务附属控件按需刷新，并取消功能关闭后尚未执行的帧回调，降低乱序任务和战斗期间的后台开销。",
        "物品等级、市场筛选和地图编号改为按交互与数据消息刷新；DPS 启动器及收益、强化浮窗缩小观察范围，并移除高 GPU 占用的背景模糊。",
        "强化成本现在与生产收益和宝箱估算共用同一个自定义快捷键；桌面端按住触发，移动端长按触发。",
        "版本公告恢复按版本独立保存，26.4.6 的历史内容不再混入本版公告。",
        "生产购物清单现在默认补齐上一层成品与当前步骤材料，也可通过“所选链条”开关按勾选阶段补齐；有限次数的总产出、耗时和利润不再被当前库存截断，无限次数且无库存时会明确显示为 0。",
        "任务页在当前页面刷新出新任务时，会立即将所有新任务置顶，再按专业和战斗分类排序；普通进度刷新继续保持卡片位置稳定。",
        "修复不同缩放比例或窄窗口下任务页礼物、未读提示和普通任务卡宽度不一致、列边界错位及横向溢出。",
        "修复聊天框或数量输入框仍有焦点时，按住 Ctrl 等修饰键不显示生产利润、宝箱估算和强化成本面板；自定义字母键仍会在输入时避免误触。",
      ]),
      en: Object.freeze([
        "Fixed an occasional bottom white strip and upward-shifted game layout after mobile browser toolbar changes. Sunny's enhancement multiplier buttons can again add the net shortages for their expected action counts to the shopping cart.",
        "Asset Center legend visibility now persists through live asset refreshes.",
        "Fixed inventory scores and total assets, the current-action countdown, task merging and auto-return, and hourly battle statistics not appearing or activating across all nine official game languages. Equipment also stays excluded from inventory sorting in every language.",
        "Refined back equipment no longer adds its untradeable base item to the shopping list. Production duration shortcuts now round up using current total efficiency so queues do not finish before the selected duration.",
        "Fixed duplicate train-planning controls on tasks, live asset refreshes closing date pickers, and remaining counts and completion estimates intermittently missing from the current-action bar while enhancing.",
        "The feedback review console now shows each reporter's MWITools version. Important-update manifests fall back to the feedback server when GitHub fails, show the latest version explicitly, and appear at most once per version.",
        "Mobile production summaries now use a compact two-column layout, and the mobile current-action bar keeps only the remaining count and time while shrinking to its content. Desktop keeps the finish-time estimate. The Feedback Center launcher is shortened to a single-line MWITools label.",
        "The DPS panel now refreshes once per second while damage, healing, and kills remain event-driven. Long suspended gaps fast-forward graph buckets instead of replaying every missing interval.",
        "Task semantic matching and train upgrade lookups now use indexes, task decorations refresh on demand, and queued frames are cancelled on feature cleanup to reduce shuffled-task and combat overhead.",
        "Item levels, market filters, and map indexes now refresh on interactions and data messages. DPS launcher and estimate-panel observers are narrower, and expensive backdrop blur was removed.",
        "Enhancement costs now share the same custom shortcut as production profit and loot chest estimates: hold the key on desktop or long-press on touch devices.",
        "Release announcements are stored separately by version again, so the 26.4.6 history is no longer mixed into this release.",
        "Production shopping lists now default to the direct predecessor and current-step materials, with a “Selected chain” switch for the checked stages. Finite totals are no longer capped by current inventory, while infinite production with no stock now clearly shows zero.",
        "When new tasks arrive on the current task page, all new tasks now move to the top before profession and combat sorting. Ordinary progress refreshes continue to keep card positions stable.",
        "Fixed mismatched widths, misaligned column edges, and horizontal overflow between gift, unread-notice, and regular task cards at different zoom levels or in narrow windows.",
        "Fixed production profit, loot estimate, and enhancement cost panels not appearing while Ctrl or another modifier key was held with focus still in chat or a quantity input. Custom letter shortcuts remain suppressed while typing.",
      ]),
    }),
  }),
  Object.freeze({
    id: "26.4.6",
    version: "26.4.6",
    publishedAt: "2026-08-12",
    title: Object.freeze({
      zh: "26.4.6 更新公告",
      en: "Version 26.4.6 update",
    }),
    emphasizedBodyIndexes: Object.freeze([6]),
    body: Object.freeze({
      zh: Object.freeze([
        "意见反馈升级为意见中心，新增版本公告，并统一使用红点提醒反馈回复和新公告。",
        "任务页改为平铺布局，支持新任务、已完成任务、生活专业、战斗和四个副本的排序与图标筛选，并提供手动重新排序。",
        "资产中心支持在历史记录缺失日期之间补录七项资产；同一轮资产估值固定使用一份行情快照，避免实时价格变化造成统计口径不一致。",
        "公会经验统计改为近 6 小时、24 小时和成员本周平均速率；七日趋势使用 6 小时滚动平均，并修正升级经验与预计升级时间计算。",
        "新增铁牛模式适配开关，自动识别铁牛和旧铁牛角色；开启后隐藏不可用的市场价格、利润与市场采购操作，同时保留资产和宝箱估值。",
        "修复点金、分解、转化和解精炼的完成时间：现在会结合所选物品批量、催化剂、金币、完成次数和当前周期计算，缺少选择时不再显示无穷大。",
        "生产利润和宝箱估算悬浮默认需要同时按住 Ctrl，可在设置中改成任意单键；移动端均需 800 毫秒长按，并支持滑动取消与点外关闭。",
        "迷宫活动期间暂停所有生活装备提醒，离开迷宫后自动恢复。",
        "购物车升级链新增“从上一步开始”，可直接购买上一层成品与当前步骤材料，不再继续拆解上一层装备。",
        "资产与吃书经验不再显示浮点尾数；宝箱碎片自制钥匙会计入工匠减耗、浓缩倍率和泡饮成本，并可选择忽略所有牛铃价值。",
        "购物车新增默认关闭的“加购后自动展开”，开启后任意入口成功加购都会直接打开购物清单。",
        "兼容游戏全部九种内置语言；库存、悬浮窗、任务、行动、市场和 DPS 等功能现在会直接使用游戏当前语言的官方词表，不再因繁体中文或其他语言名称不同而失效。",
        "移除作用有限的消耗品回复速度、单位回复成本和理论每日用量显示。",
        "修复购物车数量加减按钮长按后可能无法停止，现在松手、清空、删除、收起或切换页签都会立即结束连续加减。",
        "数字解析和显示现在跟随游戏内语言，修复逗号作为小数点、句点或空格作为千分位时，生产材料、房屋数量、任务进度和行动时间计算错误，并稳定公会经验速率条宽度。",
        "修复中文以外的游戏语言下火车点击加入队列后不续站，以及角色管理页不显示盈亏标签的问题。",
        "修复全服技能与公会排行榜可能被经验速率排序或当前角色置顶改变顺序；经验速率继续作为只读信息显示。",
        "资产中心的分项图表改为显示各日期的实际资产持有值，图例可点击隐藏或恢复曲线，悬浮数值使用 K/M/B/T 单位。",
        "修复精炼生活披风等背部装备提示没有新缺料的问题；强化缺料加购移至右侧信息列，单阶段与多阶段升级链均可正确加入购物车。",
        "关闭产出与库存摘要后不再重新出现本次生产摘要；同时减少任务页重复的多语言匹配和插件自身刷新，改善英文界面卡顿。",
      ]),
      en: Object.freeze([
        "Feedback is now the Feedback Center, with release announcements and one red-dot notification for replies and new announcements.",
        "Tasks now use a flat layout with sorting and icon filters for new, completed, profession, combat, and four dungeon categories, plus manual re-sorting.",
        "The Asset Center can insert seven-component records into missing historical dates. One market snapshot is used per valuation session to keep totals consistent while live prices change.",
        "Guild XP now shows 6-hour, 24-hour, and member this-week average rates. The seven-day trend uses a 6-hour rolling average, with corrected level requirements and ETA calculations.",
        "Added an Iron Cow adaptation switch that recognizes both Iron Cow modes. When enabled, unavailable market prices, profits, and marketplace purchasing actions are hidden while asset and loot chest valuations remain available.",
        "Fixed completion times for Coinify, Decompose, Transmute, and Unrefine by accounting for the selected stack, bulk size, catalyst, coins, completed count, and current cycle. Missing selections no longer appear as infinite.",
        "Production profit and loot chest estimate tooltips now require holding Ctrl by default, with any single key configurable in settings. Both use an 800 ms long press on touch devices with movement cancellation and outside-tap dismissal.",
        "All skilling equipment reminders pause during an active Labyrinth run and resume automatically after leaving it.",
        "Upgrade chains now offer “Start from previous” to buy the direct predecessor and current-step materials without breaking the predecessor down further.",
        "Asset and ability-book XP displays no longer show floating-point tails. Fragment-crafted key estimates now include Artisan reduction, concentration, and drink costs, with an option to ignore all Cowbell value.",
        "The cart adds an off-by-default “Expand after adding” option that opens the shopping list after any successful addition.",
        "Added compatibility with all nine built-in game languages. Inventory, tooltips, tasks, actions, marketplace tools, DPS, and related features now use the official dictionary for the active game language instead of failing on Traditional Chinese or other localized names.",
        "Removed the low-value consumable recovery-rate, cost-per-recovery, and theoretical daily-use display.",
        "Fixed shopping-cart quantity buttons sometimes continuing forever after a long press. Releasing, clearing, deleting, collapsing, or changing tabs now stops repeat adjustments immediately.",
        "Number parsing and display now follow the in-game language, fixing production materials, house quantities, task progress, and action timing when commas are decimals and periods or spaces are grouping separators, while stabilizing guild XP rate-bar widths.",
        "Fixed trains not advancing after queue submission and the P/L tab missing from Character Management when the game uses a non-Chinese language.",
        "Fixed standard skill and guild leaderboard order being changed by XP-rate sorting or current-character pinning; XP rates remain available as read-only information.",
        "Asset component charts now show actual holdings for each date, legends can hide and restore lines, and hover values use K/M/B/T units.",
        "Fixed refined skilling capes and other back equipment reporting no new shortages. Enhancement shopping now sits in the right-hand information column, and both single- and multi-stage upgrade chains add materials correctly.",
        "Disabling the output and inventory summary now keeps the production summary hidden. Repeated multilingual task matching and MWITools-owned refreshes were also reduced to improve English task-page performance.",
      ]),
    }),
  }),
]);

function defaultGetValue(key, fallback) {
  try {
    return typeof GM_getValue === "function"
      ? GM_getValue(key, fallback)
      : fallback;
  } catch {
    return fallback;
  }
}

function defaultSetValue(key, value) {
  try {
    if (typeof GM_setValue === "function") GM_setValue(key, value);
  } catch {
    // A storage failure must not prevent the center from opening.
  }
}

function parseSeenIds(value) {
  const parsed = typeof value === "string" ? JSON.parse(value || "[]") : value;
  return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
}

export class AnnouncementStore {
  constructor({
    announcements = ANNOUNCEMENTS,
    getValue = defaultGetValue,
    setValue = defaultSetValue,
  } = {}) {
    this.announcements = [...announcements].sort(
      (left, right) =>
        String(right.publishedAt).localeCompare(String(left.publishedAt)) ||
        String(right.version).localeCompare(String(left.version), undefined, {
          numeric: true,
        }),
    );
    this.getValue = getValue;
    this.setValue = setValue;
    try {
      this.seenIds = parseSeenIds(this.getValue(STORAGE_KEY, []));
    } catch {
      this.seenIds = new Set();
    }
  }

  list() {
    return [...this.announcements];
  }

  unread() {
    return this.announcements.filter((item) => !this.seenIds.has(item.id));
  }

  markAllRead() {
    const unread = this.unread();
    if (!unread.length) return 0;
    for (const item of unread) this.seenIds.add(item.id);
    this.setValue(STORAGE_KEY, [...this.seenIds]);
    return unread.length;
  }
}

export const announcementStorageKey = STORAGE_KEY;
