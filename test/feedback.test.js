import assert from "node:assert/strict";
import test from "node:test";

import { JSDOM } from "jsdom";

const dom = new JSDOM(
  `<!doctype html><html lang="zh-CN"><head></head><body><header><div id="identity"><div class="Header_totalLevel__test">总等级: 2178</div></div></header></body></html>`,
  { url: "https://test.milkywayidle.com/" },
);
globalThis.document = dom.window.document;
globalThis.window = dom.window;
globalThis.location = dom.window.location;
globalThis.localStorage = dom.window.localStorage;
globalThis.FormData = dom.window.FormData;
globalThis.URL = dom.window.URL;

const { runtime } = await import("../src/core/runtime.js");
const { FeedbackPanel } =
  await import("../src/features/opinion-center/panel.js");
const { normalizeImageLinks } =
  await import("../src/features/opinion-center/client.js");
const { ANNOUNCEMENTS, AnnouncementStore } =
  await import("../src/features/opinion-center/announcements.js");
const { ensureHeaderToolsHost, removeHeaderToolsHostIfEmpty } =
  await import("../src/features/header-tools.js");
runtime.config.isZH = true;

function announcementStore({ seen = [], announcements } = {}) {
  let saved = [...seen];
  return new AnnouncementStore({
    announcements,
    getValue: () => saved,
    setValue: (_key, value) => {
      saved = value;
    },
  });
}

test("feedback image links only accept up to three HTTP(S) URLs", () => {
  assert.deepEqual(
    normalizeImageLinks(
      " https://img.example/a.png\n\nhttp://img.example/b.webp ",
    ),
    ["https://img.example/a.png", "http://img.example/b.webp"],
  );
  assert.throws(
    () => normalizeImageLinks("https://a\nhttps://b\nhttps://c\nhttps://d"),
    /3 个/,
  );
  assert.throws(() => normalizeImageLinks("javascript:alert(1)"), /HTTP/);
  assert.throws(() => normalizeImageLinks("not a url"), /格式/);
});

test("feedback button shares the header tools row after settings and remains a singleton", async () => {
  const client = {
    list: async () => ({
      items: [],
      unread: 0,
      quota: { limit: 2, remaining: 2 },
    }),
  };
  const scope = runtime.createCleanupScope();
  const host = ensureHeaderToolsHost();
  const settingsButton = document.createElement("button");
  settingsButton.id = "mwitools-settings-button";
  host.append(settingsButton);
  const panel = new FeedbackPanel({ client, scope });
  const first = panel.ensureButton();
  const second = panel.ensureButton();
  assert.equal(first, second);
  assert.equal(host.previousElementSibling.textContent, "总等级: 2178");
  assert.deepEqual(
    [...host.children].map((element) => element.id),
    ["mwitools-settings-button", "mwitools-feedback-button"],
  );
  assert.equal(first.textContent, "✉MWITools");
  assert.equal(
    document.querySelectorAll("#mwitools-feedback-button").length,
    1,
  );
  assert.equal(document.querySelectorAll("#mwitools-feedback-root").length, 1);
  assert.ok(document.querySelector('textarea[name="imageLinks"]'));
  assert.equal(
    document.querySelector(".mwi-feedback-image-help").href,
    "https://tupian.li/",
  );
  assert.equal(document.querySelector('input[type="file"]'), null);
  assert.equal(
    document.querySelector(".mwi-feedback-head h2").textContent,
    "MWITools 意见中心",
  );
  const launcherStyle = document.querySelector(
    "#mwitools-feedback-style",
  ).textContent;
  assert.match(launcherStyle, /font-size:10px/);
  assert.match(launcherStyle, /white-space:nowrap/);
  assert.match(
    launcherStyle,
    /@media\(max-width:620px\)\{#mwitools-feedback-button\{font-size:9px\}/,
  );
  assert.match(
    launcherStyle,
    /\.mwi-feedback-body\{min-height:0;flex:1 1 auto;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain/,
  );
  assert.match(
    launcherStyle,
    /\.mwi-feedback-field textarea\{min-height:105px;max-height:38vh;max-height:38dvh;field-sizing:content/,
  );
  assert.match(
    launcherStyle,
    /@media\(max-width:620px\).*\.mwi-feedback-modal\{max-height:calc\(100vh - 12px\);max-height:calc\(100dvh - 12px\)\}.*\.mwi-feedback-tabs\{flex:0 0 auto\}/,
  );
  document.body.style.overflow = "auto";
  await panel.open();
  assert.equal(document.body.style.overflow, "hidden");
  panel.showTab("announcements");
  const body = panel.root.querySelector(".mwi-feedback-body");
  body.scrollTop = 120;
  panel.renderAnnouncements();
  assert.equal(body.scrollTop, 120);
  panel.close();
  assert.equal(document.body.style.overflow, "auto");
  runtime.config.isZH = false;
  panel.ensureButton();
  assert.equal(
    first.querySelector(".mwi-opinion-label").textContent,
    "MWITools",
  );
  assert.match(first.getAttribute("aria-label"), /MWITools Feedback Center/);
  panel.items = [
    {
      id: "english-status",
      status: "pending",
      title: "English status",
      updatedAt: "2026-08-10T00:00:00.000Z",
    },
  ];
  panel.renderList();
  assert.equal(
    document.querySelector(".mwi-feedback-status").textContent,
    "Pending",
  );
  runtime.config.isZH = true;
  scope.cleanup();
  settingsButton.remove();
  removeHeaderToolsHostIfEmpty();
  assert.equal(document.querySelector("#mwitools-feedback-button"), null);
  assert.equal(document.querySelector("#mwitools-feedback-root"), null);
  assert.equal(document.querySelector("#mwitools-header-tools"), null);
});

test("header replacement reuses one launcher without accumulating scope cleanup closures", () => {
  const scope = runtime.createCleanupScope();
  const event = scope.event;
  let launcherBindings = 0;
  scope.event = (target, ...args) => {
    if (target.id === "mwitools-feedback-button") launcherBindings++;
    return event(target, ...args);
  };
  const panel = new FeedbackPanel({ client: {}, scope });
  const launcher = panel.ensureButton();
  try {
    for (let i = 0; i < 30; i++) {
      document.querySelector("header").remove();
      panel.ensureButton();
      assert.equal(
        launcher.parentElement,
        null,
        "removed headers must release the launcher immediately",
      );
      const header = document.createElement("header");
      header.innerHTML =
        '<div id="identity"><div class="Header_totalLevel__test">总等级: 2178</div></div>';
      document.body.prepend(header);
      assert.equal(panel.ensureButton(), launcher);
    }
    assert.equal(launcherBindings, 1);
    assert.equal(
      document.querySelectorAll("#mwitools-feedback-button").length,
      1,
    );
  } finally {
    scope.cleanup();
  }
});

test("opinion center combines feedback and announcement unread states into one dot", async () => {
  const cases = [
    { feedback: 0, announcementSeen: true, unread: false },
    { feedback: 1, announcementSeen: true, unread: true },
    { feedback: 0, announcementSeen: false, unread: true },
    { feedback: 1, announcementSeen: false, unread: true },
  ];
  for (const item of cases) {
    const scope = runtime.createCleanupScope();
    const panel = new FeedbackPanel({
      client: {
        list: async () => ({
          items: item.feedback
            ? [{ id: "reply", unread: true, status: "processing" }]
            : [],
          unread: item.feedback,
          quota: { limit: 2, remaining: 2 },
        }),
      },
      scope,
      announcements: announcementStore({
        seen: item.announcementSeen ? ANNOUNCEMENTS.map(({ id }) => id) : [],
      }),
    });
    const button = panel.ensureButton();
    await panel.refresh();
    assert.equal(button.dataset.unread, String(item.unread));
    assert.equal(button.querySelector(".mwi-opinion-dot").hidden, !item.unread);
    scope.cleanup();
  }
});

test("opening the center prioritizes announcements and clears every unread source", async () => {
  const marked = [];
  const announcements = announcementStore();
  const scope = runtime.createCleanupScope();
  const panel = new FeedbackPanel({
    client: {
      list: async () => ({
        items: [
          {
            id: "admin-reply",
            unread: true,
            status: "processing",
            title: "Reply",
            updatedAt: "2026-08-12T00:00:00.000Z",
          },
        ],
        unread: 1,
        quota: { limit: 2, remaining: 2 },
      }),
      markRead: async (id) => marked.push(id),
    },
    scope,
    announcements,
  });
  const button = panel.ensureButton();
  await panel.refresh();
  await panel.open();
  await Promise.resolve();

  assert.equal(button.dataset.unread, "false");
  assert.equal(announcements.unread().length, 0);
  assert.deepEqual(marked, ["admin-reply"]);
  assert.equal(
    panel.root.querySelector('[data-tab="announcements"]').dataset.active,
    "true",
  );
  scope.cleanup();
});

test("opening feedback-only activity lands on My feedback", async () => {
  const scope = runtime.createCleanupScope();
  const panel = new FeedbackPanel({
    client: {
      list: async () => ({
        items: [
          {
            id: "feedback-only",
            unread: true,
            status: "processing",
            title: "Reply",
            updatedAt: "2026-08-12T00:00:00.000Z",
          },
        ],
        unread: 1,
        quota: { limit: 2, remaining: 2 },
      }),
      markRead: async () => {},
    },
    scope,
    announcements: announcementStore({
      seen: ANNOUNCEMENTS.map(({ id }) => id),
    }),
  });
  panel.ensureButton();
  await panel.refresh();
  await panel.open();
  assert.equal(
    panel.root.querySelector('[data-tab="mine"]').dataset.active,
    "true",
  );
  scope.cleanup();
});

test("failed feedback acknowledgements stay suppressed and retry on polling", async () => {
  let attempts = 0;
  const scope = runtime.createCleanupScope();
  const panel = new FeedbackPanel({
    client: {
      list: async () => ({
        items: [
          {
            id: "retry-reply",
            unread: true,
            status: "processing",
            title: "Retry",
            updatedAt: "2026-08-12T00:00:00.000Z",
          },
        ],
        unread: 1,
        quota: { limit: 2, remaining: 2 },
      }),
      markRead: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("temporary failure");
      },
    },
    scope,
    announcements: announcementStore({ seen: ["26.4.7"] }),
  });
  const button = panel.ensureButton();
  await panel.refresh();
  await panel.open();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(attempts, 1);
  assert.equal(button.dataset.unread, "false");

  await panel.refresh();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(attempts, 2);
  assert.equal(panel.pendingReadIds.size, 0);
  assert.equal(button.dataset.unread, "false");
  scope.cleanup();
});

test("announcements remain usable when the feedback service is unavailable", async () => {
  const announcements = announcementStore();
  const scope = runtime.createCleanupScope();
  const panel = new FeedbackPanel({
    client: {
      list: async () => {
        throw new Error("network unavailable");
      },
    },
    scope,
    announcements,
  });
  const button = panel.ensureButton();
  assert.equal(button.dataset.unread, "true");
  await panel.open();
  assert.equal(button.dataset.unread, "false");
  assert.equal(announcements.unread().length, 0);
  assert.match(panel.root.textContent, /26\.4\.7 更新公告/);
  scope.cleanup();
});

test("announcement store sorts releases newest first and persists all seen IDs", () => {
  let saved = [];
  const store = new AnnouncementStore({
    announcements: [
      {
        id: "1",
        version: "1.0",
        publishedAt: "2026-01-01",
        title: { zh: "旧", en: "Old" },
        body: { zh: [], en: [] },
      },
      {
        id: "2",
        version: "2.0",
        publishedAt: "2026-02-01",
        title: { zh: "新", en: "New" },
        body: { zh: [], en: [] },
      },
    ],
    getValue: () => saved,
    setValue: (_key, value) => {
      saved = value;
    },
  });
  assert.deepEqual(
    store.list().map((item) => item.id),
    ["2", "1"],
  );
  assert.equal(store.markAllRead(), 2);
  assert.deepEqual(saved.sort(), ["1", "2"]);
  assert.equal(store.markAllRead(), 0);
  const reloaded = new AnnouncementStore({
    announcements: store.list(),
    getValue: () => saved,
    setValue: () => {},
  });
  assert.equal(reloaded.unread().length, 0);
});

test("announcement copy follows the MWITools language", () => {
  const scope = runtime.createCleanupScope();
  const panel = new FeedbackPanel({
    client: { list: async () => ({ items: [] }) },
    scope,
    announcements: announcementStore({ seen: ["26.4.7"] }),
  });
  runtime.config.isZH = false;
  panel.showTab("announcements");
  assert.match(panel.root.textContent, /Version 26\.4\.7 update/);
  assert.match(panel.root.textContent, /Tasks now use a flat layout/);
  runtime.config.isZH = true;
  scope.cleanup();
});

test("the shared Ctrl tooltip announcement is red, bold, and underlined", () => {
  const scope = runtime.createCleanupScope();
  const panel = new FeedbackPanel({
    client: { list: async () => ({ items: [] }) },
    scope,
    announcements: announcementStore({ seen: ["26.4.7"] }),
  });

  const emphasized = panel.root.querySelector(
    ".mwi-announcement-card li strong u",
  );
  assert.match(emphasized?.textContent ?? "", /按住 Ctrl/);
  assert.match(emphasized?.textContent ?? "", /宝箱估算/);
  assert.equal(
    panel.root.querySelectorAll(".mwi-announcement-card li strong u").length,
    1,
  );
  assert.match(
    document.querySelector("#mwitools-feedback-style").textContent,
    /\.mwi-announcement-card li strong\{color:#ff5f66\}/,
  );
  scope.cleanup();
});

test("26.4.29 leads with the cart migration and announces multi-goal planning", () => {
  const release = ANNOUNCEMENTS[0];
  assert.equal(release.version, "26.4.29");
  assert.equal(release.publishedAt, "2026-12-29");
  assert.match(release.title.zh, /重要更新/);
  assert.match(release.title.en, /important update/);
  assert.equal(release.body.zh.length, release.body.en.length);
  assert.match(release.body.zh[0], /旧购物车.*清空.*重算.*重新添加额外采购/);
  assert.match(
    release.body.en[0],
    /old cart.*cleared.*recalculated.*extra purchases again/,
  );
  assert.match(release.body.zh[1], /多种成品.*合并材料缺口/);
  assert.match(release.body.en[1], /several goals.*combine material shortages/);
});

test("26.4.28 announces the single-loadout comparison as an important update", () => {
  const release = ANNOUNCEMENTS.find(({ version }) => version === "26.4.28");
  assert.equal(release.version, "26.4.28");
  assert.equal(release.publishedAt, "2026-12-24");
  assert.match(release.title.zh, /重要更新/);
  assert.match(release.title.en, /important update/);
  assert.equal(release.body.zh.length, release.body.en.length);
  assert.match(release.body.zh[0], /头部参考.*一套实战技能.*100 级/);
  assert.match(
    release.body.en[0],
    /one combat loadout.*top reference.*level 100/,
  );
  assert.match(release.body.zh[1], /锤和火法.*治疗参考值为 0/);
  assert.match(
    release.body.en[1],
    /mace and fire mage.*healing reference is 0/,
  );
  assert.match(release.body.zh[2], /个人评分公式.*满分参照保持不变/);
  assert.match(release.body.en[2], /Personal scoring formulas.*stay the same/);
});

test("26.4.27 announces class comparisons and how party damage attribution works", () => {
  const release = ANNOUNCEMENTS.find(({ version }) => version === "26.4.27");
  assert.equal(release.version, "26.4.27");
  assert.equal(release.publishedAt, "2026-12-24");
  assert.equal(release.body.zh.length, release.body.en.length);
  assert.match(release.body.zh[0], /头部参考.*战斗着装评分/);
  assert.match(release.body.en[0], /top reference.*Combat Gear Score/);
  assert.match(
    release.body.zh[1],
    /默认开启.*诅咒、血刃斩和碎裂冲击.*斜纹.*设置/,
  );
  assert.match(
    release.body.en[1],
    /on by default.*Curse, Maim and Fracturing Impact.*stripes.*settings/,
  );
  for (const body of Object.values(release.body)) assert.match(body[2], /Layu/);
});

test("26.4.26 announces the combat radar and estimated damage boosts in both languages", () => {
  const release = ANNOUNCEMENTS.find(({ version }) => version === "26.4.26");
  assert.equal(release.version, "26.4.26");
  assert.equal(release.publishedAt, "2026-12-24");
  assert.equal(release.body.zh.length, release.body.en.length);
  assert.match(release.body.zh[0], /战斗雷达.*战斗着装评分.*30%.*20%/);
  assert.match(release.body.en[0], /combat radar.*Combat Gear Score.*30%.*20%/);
  assert.match(release.body.zh[1], /增伤部分.*估算.*原始伤害/);
  assert.match(release.body.en[1], /estimated damage boosts.*raw damage/);
});

test("26.4.25 announces queue and shopping fixes in both languages", () => {
  const release = ANNOUNCEMENTS.find(({ version }) => version === "26.4.25");
  assert.equal(release.version, "26.4.25");
  assert.equal(release.publishedAt, "2026-12-24");
  assert.equal(release.body.zh.length, release.body.en.length);
  assert.match(release.body.zh[0], /行动队列.*窄屏.*结束时间/);
  assert.match(
    release.body.en[0],
    /Action queue.*narrow screens.*Finish times/,
  );
  assert.match(release.body.zh[1], /任务火车.*预留.*缺口/);
  assert.match(release.body.en[1], /task trains.*reserved.*shortfall/);
  assert.match(release.body.zh[2], /购物车.*实际次数.*快捷键/);
  assert.match(release.body.en[2], /Cart.*every action.*shortcut/);
});

test("26.4.24 announces the feedback fixes in both languages", () => {
  const release = ANNOUNCEMENTS.find(({ version }) => version === "26.4.24");
  assert.equal(release.version, "26.4.24");
  assert.equal(release.publishedAt, "2026-12-06");
  assert.equal(release.body.zh.length, release.body.en.length);
  assert.match(release.body.zh.join("\n"), /DPS.*500 KB.*收藏.*重连/);
  assert.match(release.body.en.join("\n"), /DPS.*500 KB.*favorites.*reconnect/);
  assert.match(release.body.zh.join("\n"), /手动输入的次数会保留/);
  assert.match(release.body.en.join("\n"), /Counts entered manually.*are kept/);
});

test("26.4.23 announces memory fixes as an important update", () => {
  const release = ANNOUNCEMENTS.find(({ version }) => version === "26.4.23");
  assert.equal(release.version, "26.4.23");
  assert.equal(release.publishedAt, "2026-10-19");
  assert.match(release.title.zh, /重要更新/);
  assert.match(release.title.en, /important update/);
  assert.equal(release.body.zh.length, release.body.en.length);
  assert.match(release.body.zh.join("\n"), /后台战斗.*消息.*堆积/);
  assert.match(release.body.en.join("\n"), /Background combat.*backlog/);
});

test("announcement history preserves each release separately through 26.4.29", () => {
  const history = ANNOUNCEMENTS.slice(
    ANNOUNCEMENTS.findIndex(({ version }) => version === "26.4.23"),
  );
  assert.equal(history[1].publishedAt, "2026-10-13");
  assert.equal(history[1].body.zh.length, 3);
  assert.equal(history[1].body.en.length, 3);
  assert.match(
    history[1].body.zh.join("\n"),
    /分批删除.*公会经验[\s\S]*导入旧备份/,
  );
  assert.equal(history[2].publishedAt, "2026-10-12");
  assert.equal(history[2].body.zh.length, 2);
  assert.equal(history[2].body.en.length, 2);
  assert.match(
    history[2].body.zh.join("\n"),
    /移除本地公会经验[\s\S]*已有经验历史保留/,
  );
  const release19 = history[4];
  const release18 = history[5];
  const release17 = history[6];
  const release16 = history[7];
  const release15 = history[8];
  const latest = history[9];
  const newest = history[10];
  const current = history[11];
  const previous = history[12];
  const prior = history[13];
  const older = history[14];
  const oldest = history[15];
  const earliest = history[16];
  assert.deepEqual(
    ANNOUNCEMENTS.map(({ version }) => version),
    [
      "26.4.29",
      "26.4.28",
      "26.4.27",
      "26.4.26",
      "26.4.25",
      "26.4.24",
      "26.4.23",
      "26.4.22",
      "26.4.21",
      "26.4.20",
      "26.4.19",
      "26.4.18",
      "26.4.17",
      "26.4.16",
      "26.4.15",
      "26.4.14",
      "26.4.13",
      "26.4.12",
      "26.4.11",
      "26.4.9",
      "26.4.8",
      "26.4.7",
      "26.4.6",
    ],
  );
  assert.equal(history[3].publishedAt, "2026-10-10");
  assert.equal(history[3].body.zh.length, 2);
  assert.equal(history[3].body.en.length, 2);
  assert.match(history[3].body.zh.join("\n"), /压缩分页.*旧存储/);
  assert.equal(release19.version, "26.4.19");
  assert.equal(release19.publishedAt, "2026-10-03");
  assert.equal(release19.body.zh.length, 4);
  assert.equal(release19.body.en.length, 4);
  assert.match(
    release19.body.zh.join("\n"),
    /资产计入设置[\s\S]*内存[\s\S]*曲线缓存/,
  );
  assert.match(
    release19.body.en.join("\n"),
    /asset inclusion settings[\s\S]*memory[\s\S]*curve caches/,
  );
  assert.equal(release18.version, "26.4.18");
  assert.equal(release18.publishedAt, "2026-09-28");
  assert.match(release18.title.zh, /重要更新/);
  assert.match(release18.title.en, /important update/);
  assert.equal(release18.body.zh.length, 12);
  assert.equal(release18.body.en.length, 12);
  assert.match(
    release18.body.zh.join("\n"),
    /4%[\s\S]*任务返回[\s\S]*共享材料[\s\S]*右键[\s\S]*统一备份[\s\S]*聊天字号[\s\S]*重要更新/,
  );
  assert.match(
    release18.body.en.join("\n"),
    /4%[\s\S]*task return[\s\S]*shared inventory[\s\S]*right-click[\s\S]*Unified backups[\s\S]*Chat font[\s\S]*important update/,
  );
  assert.equal(release17.version, "26.4.17");
  assert.equal(release17.publishedAt, "2026-08-28");
  assert.equal(release17.body.zh.length, release17.body.en.length);
  assert.equal(release17.body.zh.length, 10);
  assert.match(
    release17.body.zh.join("\n"),
    /Buff\/Debuff.*数字倒计时.*Buff 图标.*DPS.*HPS.*主统计面板[\s\S]*地牢标识.*右上角[\s\S]*库存资产.*冻结快照[\s\S]*生产升级配方.*升级自.*缺\/余[\s\S]*24 小时 XP\/h[\s\S]*放弃任务.*二次确认.*卡片顺序[\s\S]*游戏资源注册表.*扫描全页 SVG.*错峰播放.*动画.*自身徽章写入.*卡顿[\s\S]*高热网络梗.*不同梗主题[\s\S]*Buff → DPS → HPS → Buff.*不联动主统计面板.*最多显示两位小数[\s\S]*标记为重要更新/,
  );
  assert.equal(release16.version, "26.4.16");
  assert.equal(release16.publishedAt, "2026-08-20");
  assert.match(release16.title.zh, /26\.4\.16 更新公告/);
  assert.match(release16.title.en, /Version 26\.4\.16 update/);
  assert.equal(release16.body.zh.length, release16.body.en.length);
  assert.equal(release16.body.zh.length, 13);
  assert.match(
    release16.body.zh.join("\n"),
    /任务首次刷新[\s\S]*地图编号[\s\S]*光辉袍服[\s\S]*烈焰袍服[\s\S]*DPS 命中率[\s\S]*五人队[\s\S]*q7\.nainai\.eu\.org[\s\S]*任务代币[\s\S]*生产制作页[\s\S]*公会信誉[\s\S]*铁牛排行榜支持[\s\S]*多个任务[\s\S]*单行循环滚动[\s\S]*连接权限[\s\S]*90,3 XP[\s\S]*手动编辑[\s\S]*MWI DPS Tracker[\s\S]*1 MB[\s\S]*无限任务[\s\S]*精确匹配[\s\S]*分项现在都可以点击炫耀[\s\S]*标记为重要更新/,
  );
  assert.doesNotMatch(release16.body.zh.join("\n"), /前 1 万|公开 JSON/);
  assert.doesNotMatch(
    release16.body.en.join("\n"),
    /top-10,000|public JSON|synchronizes/i,
  );
  assert.equal(release15.version, "26.4.15");
  assert.equal(release15.publishedAt, "2026-08-17");
  assert.match(release15.title.zh, /26\.4\.15 更新公告/);
  assert.match(release15.title.en, /Version 26\.4\.15 update/);
  assert.equal(release15.body.zh.length, release15.body.en.length);
  assert.equal(release15.body.zh.length, 1);
  assert.match(
    release15.body.zh.join("\n"),
    /共享页面观察配置不一致.*无法启动.*任务火车规划.*新任务标记.*任务自动返回.*任务筛选.*同时正常启用/,
  );
  assert.match(
    release15.body.en.join("\n"),
    /shared page-observer settings.*did not match.*Task train planning.*New badges.*automatic task return.*task filters.*enabled together/i,
  );
  assert.equal(latest.version, "26.4.14");
  assert.equal(latest.publishedAt, "2026-08-16");
  assert.match(latest.title.zh, /26\.4\.14 更新公告/);
  assert.match(latest.title.en, /Version 26\.4\.14 update/);
  assert.equal(latest.body.zh.length, latest.body.en.length);
  assert.equal(latest.body.zh.length, 11);
  assert.match(
    latest.body.zh.join("\n"),
    /战斗与生活着装评分.*全部战斗神龛和生活神龛.*对方公开的神龛等级.*缺少公会数据.*不影响其余评分/,
  );
  assert.match(
    latest.body.en.join("\n"),
    /Combat and Skilling Gear Scores.*every matching guild shrine.*player's public shrine levels.*missing guild data.*without affecting the remaining score/i,
  );
  assert.match(
    latest.body.zh.join("\n"),
    /26\.4\.14.*重要更新.*顶部更新提示.*长按锁定.*刷新卡片保留.*图片即时同步/,
  );
  assert.match(
    latest.body.en.join("\n"),
    /26\.4\.14.*important update.*top update prompt.*long-press.*rerolled-card retention.*artwork synchronization/i,
  );
  assert.match(
    latest.body.zh.join("\n"),
    /地牢宝箱.*精炼宝箱.*库存估值.*开箱期望.*宝箱开启钥匙.*地牢门票钥匙.*分别展示.*普通无门票宝箱.*不受影响/,
  );
  assert.match(
    latest.body.zh.join("\n"),
    /披风.*背部装备.*贤者之镜.*精炼 \+14.*保护之镜.*总成本更低/,
  );
  assert.match(
    latest.body.zh.join("\n"),
    /完整队列.*悬浮价格.*目标怪物合并.*真正新增的任务/,
  );
  assert.match(
    latest.body.zh.join("\n"),
    /流动资产.*非流动资产.*今日盈亏.*公会贡献表.*试炼层数.*闲置人数/,
  );
  assert.match(
    latest.body.zh.join("\n"),
    /打开配装下拉.*切换配装.*制造链.*生产摘要.*快捷小时.*逗号小数/,
  );
  assert.match(
    latest.body.zh.join("\n"),
    /购物清单.*滚动位置.*商品弹窗.*直接切换.*删除当前项.*下一项/,
  );
  assert.match(
    latest.body.zh.join("\n"),
    /中国服.*无 www.*TaskManager.*永久静默.*恢复提醒/,
  );
  assert.equal(newest.version, "26.4.13");
  assert.equal(newest.publishedAt, "2026-08-15");
  assert.match(newest.title.zh, /26\.4\.13 更新公告/);
  assert.match(newest.title.en, /Version 26\.4\.13 update/);
  assert.equal(newest.body.zh.length, newest.body.en.length);
  assert.equal(newest.body.zh.length, 1);
  assert.match(
    newest.body.zh.join("\n"),
    /制作界面.*升级耗时.*自动填写生产次数.*界面刷新.*当前等级 \+1.*130 级.*135 级.*继续保留 135 级/,
  );
  assert.equal(current.version, "26.4.12");
  assert.equal(current.publishedAt, "2026-08-15");
  assert.match(current.title.zh, /26\.4\.12 更新公告/);
  assert.match(current.title.en, /Version 26\.4\.12 update/);
  assert.equal(previous.version, "26.4.11");
  assert.equal(previous.publishedAt, "2026-08-14");
  assert.match(previous.title.zh, /26\.4\.11 重要更新公告/);
  assert.match(previous.title.en, /Important version 26\.4\.11 update/);
  assert.equal(prior.version, "26.4.9");
  assert.equal(prior.publishedAt, "2026-08-13");
  assert.equal(older.version, "26.4.8");
  assert.equal(oldest.version, "26.4.7");
  assert.equal(earliest.version, "26.4.6");
  assert.equal(earliest.publishedAt, "2026-08-12");
  assert.equal(current.body.zh.length, current.body.en.length);
  assert.equal(current.body.zh.length, 8);
  assert.match(
    current.body.zh.join("\n"),
    /Ranged Way Idle.*购物车.*图标.*无法点击.*保持原节点/,
  );
  assert.match(
    current.body.zh.join("\n"),
    /更新仓库.*游戏当前仓库.*项目采购缺口.*手工购物数量保持不变.*项目占用.*旧余量.*弹窗边框内.*不会下推页面.*悬浮定位.*没有自带定位基准.*正确显示.*持续重绘.*保留.*定位基准.*页面右上角.*来回切换闪烁.*仅在生产与强化详情.*战斗怪物面板.*不会再误显示/,
  );
  assert.match(
    current.body.zh.join("\n"),
    /自托管更新文件.*已经上传.*CDN 缓存刷新.*误报失败.*不再依赖.*状态读取权限/,
  );
  assert.equal(previous.body.zh.length, previous.body.en.length);
  assert.equal(previous.body.zh.length, 24);
  assert.match(
    previous.body.zh.join("\n"),
    /自托管更新源.*校验脚本、元数据、版本和更新地址.*CDN 缓存刷新/,
  );
  assert.match(
    previous.body.zh.join("\n"),
    /稳定射击.*实时命中率排行.*各怪物的命中率.*排除辅助、持续伤害、反伤/,
  );
  assert.match(
    previous.body.zh.join("\n"),
    /DPS 标题栏.*永久缺失大部分图标.*资源就绪后自动补回.*图集路径/,
  );
  assert.match(
    previous.body.zh.join("\n"),
    /恢复任务页地牢筛选按钮的官方图标.*菱形占位符.*所有匹配地牢的同尺寸图标/,
  );
  assert.match(
    current.body.zh.join("\n"),
    /眼球怪、灵魂猎手.*多个地牢.*全部匹配地牢.*自身地牢/,
  );
  assert.match(
    current.body.zh.join("\n"),
    /金币未计入库存价值.*固定按 1:1.*货币分类.*总资产.*市场行情快照.*月神之蝶.*星球 BOSS 怪物.*BOSS 刷新数据.*每 10 场.*40 次.*普通怪物与地牢任务.*原数量/,
  );
  assert.match(
    current.body.zh.join("\n"),
    /固定 Buff 区域.*卡片跳动.*独立展开为两行.*框内滚动.*跨战斗与刷新保留/,
  );
  assert.match(
    current.body.zh.join("\n"),
    /右上角快捷设置.*滚动位置.*重新打开或刷新页面.*原处继续查看/,
  );
  assert.match(
    current.body.zh.join("\n"),
    /购物车有商品.*“设置”切回“清单”.*设置内容下方.*正确移除上一页内容.*稳定显示/,
  );
  assert.match(
    previous.body.zh.join("\n"),
    /盈亏.*单核 CPU.*共享重复的页面观察/,
  );
  assert.match(previous.body.zh.join("\n"), /悬浮窗口字号.*标准、较大和最大/);
  assert.match(previous.body.zh.join("\n"), /角色初始化或重新连接.*旧库存/);
  assert.match(
    previous.body.zh.join("\n"),
    /压缩内置备用行情数据.*不增加外部 CDN/,
  );
  assert.match(
    previous.body.zh.join("\n"),
    /全部九种游戏语言.*不会新增游戏数据网络请求/,
  );
  assert.match(previous.body.zh.join("\n"), /contains 权限错误.*界面重建/);
  assert.match(
    previous.body.zh.join("\n"),
    /恢复食物与饮品的回复性价比.*回复 100 血或蓝所需金币/,
  );
  assert.match(
    previous.body.zh.join("\n"),
    /优化任务页打开速度.*复用.*避免每张任务卡重复扫描/,
  );
  assert.match(
    previous.body.zh.join("\n"),
    /DPS 命中率悬浮明细.*官方怪物图标.*快速区分/,
  );
  assert.equal(earliest.body.zh.length, 20);
  assert.equal(earliest.body.en.length, 20);
  assert.match(earliest.body.zh.join("\n"), /任务页改为平铺布局/);
  assert.doesNotMatch(current.body.zh.join("\n"), /任务页改为平铺布局/);
  assert.match(oldest.body.zh.join("\n"), /版本公告恢复按版本独立保存/);
  assert.match(older.body.zh.join("\n"), /炼金与强化/);
  assert.match(
    prior.body.zh.join("\n"),
    /切换到技能页再返回库存.*晚到回调再次写入隐藏状态也会保持可见/,
  );
  assert.match(
    prior.body.zh.join("\n"),
    /评分和总资产现在会在本次页面会话首次计算后保持不变.*单独移除摘要时也会自动补回/,
  );
  assert.match(
    prior.body.zh.join("\n"),
    /更换战斗技能后，目标等级和生产次数快捷输入不显示/,
  );
  assert.match(
    previous.body.zh.join("\n"),
    /小紫牛风格的性能初始化引导.*流畅优先.*重新开始/,
  );
  assert.match(
    previous.body.en.join("\n"),
    /Purple Cow-style performance setup.*Smooth.*restart the guide/,
  );
  assert.match(
    previous.body.zh.join("\n"),
    /左上角总进度.*应用配置后自动刷新页面/,
  );
  assert.match(
    previous.body.en.join("\n"),
    /overall progress bar.*refreshes the page automatically/,
  );
  assert.match(previous.body.zh.join("\n"), /自动开启铁牛模式适配/);
  assert.match(previous.body.zh.join("\n"), /刷新价值.*鼠标和触屏拖动排序/);
  assert.match(previous.body.zh.join("\n"), /有限时长 \+ ∞/);
  assert.match(previous.body.en.join("\n"), /MWI TaskManager/);
  assert.doesNotMatch(prior.body.zh.join("\n"), /小紫牛风格|自动开启铁牛/);
});

test("the current announcement covers task reroll and navigation compatibility", () => {
  const current = ANNOUNCEMENTS.find(({ version }) => version === "26.4.14");
  assert.match(
    current.body.zh.join("\n"),
    /利润网.*强化模拟.*插件设置.*任务图片.*Ranged Way Idle.*刷新选项/,
  );
  assert.match(
    current.body.en.join("\n"),
    /profit-site.*enhancement simulator.*script-settings.*Task artwork/i,
  );
  assert.match(current.body.en.join("\n"), /reroll options.*Ranged Way Idle/i);
  assert.match(
    current.body.zh.join("\n"),
    /筛选按钮.*长按 1 秒.*锁定.*两种刷新选项.*重新进入任务页.*任务图片.*立即.*清除已有锁定/,
  );
  assert.match(
    current.body.en.join("\n"),
    /filter buttons.*one-second.*locked type.*both reroll choices.*re-entered.*artwork.*immediately.*clears existing locks/i,
  );
  assert.match(
    current.body.zh.join("\n"),
    /只显示小锁.*不会改变筛选高亮.*再次长按解锁.*立即消失/,
  );
  assert.match(
    current.body.en.join("\n"),
    /small padlock.*without changing filter highlighting.*hold unlocks.*removes the padlock immediately/i,
  );
  assert.match(
    current.body.zh.join("\n"),
    /0\.5 秒后才开始显示.*满 1 秒才切换锁定.*普通短按.*立即.*高亮筛选.*刷新确认层.*即时同步/,
  );
  assert.match(
    current.body.en.join("\n"),
    /0\.5-second grace period.*one second.*ordinary taps immediately.*highlight filters.*synchronized.*reroll confirmation/i,
  );
  assert.match(
    current.body.zh.join("\n"),
    /确认刷新后.*支付选项仍停留.*任务图片.*立即.*不再需要点击返回.*只更新标题文字节点.*正确同步/,
  );
  assert.match(
    current.body.en.join("\n"),
    /reroll is confirmed.*artwork.*immediately.*payment choices remain.*without requiring Back navigation.*title-text-only.*synchronized/i,
  );
});

test("the announcement history covers every player-facing update bilingually", () => {
  const allZh = ANNOUNCEMENTS.flatMap(({ body }) => body.zh).join("\n");
  const allEn = ANNOUNCEMENTS.flatMap(({ body }) => body.en).join("\n");
  for (const pattern of [
    /铁牛模式适配/,
    /点金、分解、转化和解精炼/,
    /按住 Ctrl/,
    /迷宫活动期间/,
    /从上一步开始/,
    /移除作用有限的消耗品/,
    /购物车数量加减按钮/,
    /数字解析和显示现在跟随游戏内语言/,
    /中文以外的游戏语言下火车点击加入队列后不续站/,
    /分项图表改为显示各日期的实际资产持有值/,
    /实时资产刷新后继续保持隐藏或显示状态/,
    /精炼生活披风等背部装备提示没有新缺料/,
    /改善英文界面卡顿/,
    /九种官方语言下库存评分与总资产/,
    /移动浏览器工具栏变化后页面底部偶尔出现白条/,
    /Sunny 强化倍数按钮/,
  ]) {
    assert.match(allZh, pattern);
  }
  for (const pattern of [
    /Iron Cow adaptation/,
    /Coinify, Decompose, Transmute, and Unrefine/,
    /holding Ctrl/,
    /Labyrinth run/,
    /Start from previous/,
    /Removed the low-value consumable/,
    /shopping-cart quantity buttons/,
    /Number parsing and display now follow the in-game language/,
    /trains not advancing after queue submission/,
    /component charts now show actual holdings/,
    /visibility now persists through live asset refreshes/,
    /refined skilling capes and other back equipment/,
    /improve English task-page performance/,
    /all nine official game languages/,
    /mobile browser toolbar changes/,
    /Sunny's enhancement multiplier buttons/,
  ]) {
    assert.match(allEn, pattern);
  }
});

test("feedback quota failures replace the loading state with a visible error", async () => {
  const scope = runtime.createCleanupScope();
  const panel = new FeedbackPanel({
    client: {
      list: async () => {
        throw new Error("network unavailable");
      },
    },
    scope,
  });

  assert.equal(await panel.refresh(), false);
  assert.match(
    panel.root.querySelector(".mwi-feedback-quota").textContent,
    /额度查询失败.*network unavailable/,
  );
  scope.cleanup();
});

test("successful feedback submission updates quota without waiting for list refresh", async () => {
  const scope = runtime.createCleanupScope();
  const never = new Promise(() => {});
  const panel = new FeedbackPanel({
    client: {
      submit: async (value) => ({
        id: "saved-feedback",
        status: "pending",
        title: value.title,
        updatedAt: "2026-08-10T00:00:00.000Z",
      }),
      list: () => never,
    },
    scope,
  });
  panel.quota = { limit: 2, remaining: 2 };
  panel.form.elements.title.value = "Saved quickly";
  panel.form.elements.detail.value = "Details";

  await panel.submit({ preventDefault() {} });

  assert.match(panel.root.textContent, /Saved quickly/);
  assert.match(
    panel.root.querySelector(".mwi-feedback-quota").textContent,
    /1\/2/,
  );
  assert.equal(
    panel.form.querySelector(".mwi-feedback-submit").disabled,
    false,
  );
  scope.cleanup();
});
