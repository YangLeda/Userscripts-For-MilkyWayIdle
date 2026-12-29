import { sharedStorage } from "../core/shared-storage.js";
import { runtime } from "../core/runtime.js";

const MANIFEST_URL =
  "https://raw.githubusercontent.com/YangLeda/Userscripts-For-MilkyWayIdle/main/release-manifest.json";
const FALLBACK_MANIFEST_URL =
  "https://feedback.43.167.210.211.sslip.io/api/v1/release-manifest";
// The CloudFront publish workflow rewrites both full URLs along with the header.
const UPDATE_URL =
  "https://update.greasyfork.org/scripts/494467/MWITools.meta.js";
const DOWNLOAD_URL =
  "https://update.greasyfork.org/scripts/494467/MWITools.user.js";
const STYLE_ID = "mwitools-important-update-style";
const BANNER_ID = "mwitools-important-update-banner";

function t(value) {
  if (typeof value === "string") return value;
  return value?.[runtime.config.isZH ? "zh" : "en"] ?? value?.en ?? "";
}

function currentVersion() {
  return String(globalThis.GM_info?.script?.version ?? "26.4.29");
}

function isTestBuild() {
  const info = globalThis.GM_info?.script;
  return (
    /测试|test|\(dev\)/i.test(String(info?.name ?? "")) ||
    /mwitools-test/i.test(String(info?.updateURL ?? info?.downloadURL ?? ""))
  );
}

function versionParts(value) {
  return String(value ?? "")
    .split(/[.-]/)
    .map((part) => Number.parseInt(part, 10))
    .map((part) => (Number.isFinite(part) ? part : 0));
}

function compareVersions(left, right) {
  const a = versionParts(left);
  const b = versionParts(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

function skipKey(version) {
  return `MWITools_update_banner_seen_${version}`;
}

function isVersion(value) {
  return typeof value === "string" && /^\d+(?:[.-]\d+)+$/.test(value);
}

function shouldShowUpdate(version, installed = currentVersion()) {
  return Boolean(
    isVersion(version) &&
    compareVersions(installed, version) < 0 &&
    sharedStorage.getItem(skipKey(version)) !== "true",
  );
}

function shouldShowImportantUpdate(manifest, installed = currentVersion()) {
  return Boolean(
    manifest?.importantVersion &&
    compareVersions(installed, manifest.importantVersion) < 0 &&
    shouldShowUpdate(manifest.latestVersion, installed),
  );
}

async function fetchText(url, headers) {
  const response = await globalThis.fetch(url, {
    cache: "no-store",
    credentials: "omit",
    headers,
    signal: globalThis.AbortSignal?.timeout?.(5000),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.text();
}

async function requestManifest(url) {
  const request =
    typeof GM !== "undefined" && typeof GM.xmlHttpRequest === "function"
      ? GM.xmlHttpRequest
      : typeof GM_xmlhttpRequest === "function"
        ? GM_xmlhttpRequest
        : null;
  if (!request) return JSON.parse(await fetchText(url));
  const response = await new Promise((resolve, reject) => {
    const result = request({
      method: "GET",
      url,
      timeout: 5000,
      onload: resolve,
      onerror: reject,
      ontimeout: reject,
    });
    result?.then?.(resolve, reject);
  });
  if (!(response?.status >= 200 && response.status < 300))
    throw new Error("HTTP " + response?.status);
  return JSON.parse(response.responseText);
}

function validateManifest(manifest) {
  if (
    !manifest ||
    typeof manifest !== "object" ||
    manifest.version !== 1 ||
    !isVersion(manifest.latestVersion) ||
    !isVersion(manifest.importantVersion) ||
    !manifest.title ||
    typeof manifest.title !== "object" ||
    !manifest.message ||
    typeof manifest.message !== "object"
  ) {
    throw new Error(
      t({ zh: "更新清单格式无效。", en: "Invalid update manifest." }),
    );
  }
  return manifest;
}

async function fetchImportantUpdateManifest({
  urls = [MANIFEST_URL, FALLBACK_MANIFEST_URL],
  request = requestManifest,
} = {}) {
  let lastError = null;
  for (const url of urls) {
    try {
      return validateManifest(await request(url));
    } catch (error) {
      lastError = error;
    }
  }
  throw (
    lastError ??
    new Error(t({ zh: "更新清单不可用。", en: "Update manifest unavailable." }))
  );
}

let manifestCheck = null;

function getImportantUpdateManifest() {
  manifestCheck ??= fetchImportantUpdateManifest().catch((error) => {
    manifestCheck = null;
    throw error;
  });
  return manifestCheck;
}

// Check the version actually available to install. The manifest adds release
// notes and still works on networks where Greasy Fork metadata is unavailable.
async function checkForUpdate(readManifest = getImportantUpdateManifest) {
  const metadata = await fetchText(UPDATE_URL, {
    Range: "bytes=0-2048",
  }).catch(() => "");
  const version = metadata.match(/^\/\/[ \t]*@version[ \t]+(\S+)/m)?.[1];
  const latestVersion = isVersion(version) ? version : null;
  if (latestVersion && !shouldShowUpdate(latestVersion)) return null;
  const manifest = await readManifest().catch(() => null);
  if (latestVersion && manifest?.latestVersion !== latestVersion)
    return { latestVersion };
  return shouldShowUpdate(manifest?.latestVersion) ? manifest : null;
}

function updateDownloadUrl() {
  return DOWNLOAD_URL;
}

function addStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    #${BANNER_ID}{position:fixed;right:12px;bottom:max(16px,env(safe-area-inset-bottom));z-index:2147482500;box-sizing:border-box;width:min(332px,calc(100vw - 24px));padding:15px;border:1px solid #49587a;border-radius:10px;background:#171e30;color:#eef3ff;box-shadow:0 8px 28px #0007;font:500 13px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
    #${BANNER_ID} strong{display:block;color:#a9c7ff;font-size:15px}
    #${BANNER_ID} p{margin:6px 0;color:#b3bfd7;font-size:clamp(12px,3.5vw,13px)}
    #${BANNER_ID} p span{white-space:nowrap}
    #${BANNER_ID} div{max-height:32vh;overflow:auto}
    #${BANNER_ID} b{color:#69e3be}
    #${BANNER_ID} footer{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:13px}
    #${BANNER_ID} :is(button,a){box-sizing:border-box;border:0;border-radius:5px;background:#2b3650;color:inherit;cursor:pointer;font:inherit;text-decoration:none;padding:6px 10px}
    #${BANNER_ID} button:first-child{background:none;color:#b3bfd7;margin-right:auto;padding-inline:0}
    #${BANNER_ID} a{background:#405fc1;font-weight:650}
    #${BANNER_ID} :is(button,a):hover{filter:brightness(1.25)}
  `;
  document.head.append(style);
}

function renderUpdatePrompt(manifest) {
  const installed = currentVersion();
  if (!shouldShowUpdate(manifest?.latestVersion, installed)) return false;
  const { latestVersion } = manifest;
  const important = shouldShowImportantUpdate(manifest, installed);
  const { isZH } = runtime.config;
  document.getElementById(BANNER_ID)?.remove();
  addStyles();
  const card = document.createElement("aside");
  card.id = BANNER_ID;
  card.setAttribute("role", "status");
  card.innerHTML = `
    <strong></strong>
    <p><span>${isZH ? "当前版本" : "Installed"} <span data-current></span></span> → <span>${isZH ? "最新版本" : "Latest version"} <b></b></span></p>
    <div></div>
    <footer>
      <button type="button">${isZH ? "忽略本版本" : "Skip version"}</button>
      <button type="button">${isZH ? "稍后" : "Later"}</button>
      <a target="_blank" rel="noopener noreferrer">${isZH ? "打开更新页" : "Update"} ↗</a>
    </footer>`;
  card.querySelector("strong").textContent =
    (important && t(manifest.title)) ||
    (isZH ? "MWITools 有新版本" : "MWITools update available");
  card.querySelector("[data-current]").textContent = installed;
  card.querySelector("b").textContent = latestVersion;
  if (important) card.querySelector("div").textContent = t(manifest.message);
  const [skip, later] = card.querySelectorAll("button");
  skip.onclick = () => {
    sharedStorage.setItem(skipKey(latestVersion), "true");
    card.remove();
  };
  later.onclick = () => card.remove();
  const link = card.querySelector("a");
  link.href = updateDownloadUrl();
  link.onclick = () => card.remove();
  document.body.append(card);
  return true;
}

runtime.features.register({
  id: "importantUpdateBanner",
  initialize({ scope }) {
    if (isTestBuild()) return;
    let disposed = false;
    scope.timeout(async () => {
      const release = await checkForUpdate();
      if (release && !disposed)
        scope.timeout(() => renderUpdatePrompt(release), 3000);
    }, 5000);
    scope.add(() => {
      disposed = true;
      document.getElementById(BANNER_ID)?.remove();
      document.getElementById(STYLE_ID)?.remove();
    });
  },
});

Object.assign(runtime.api, {
  compareVersions,
  shouldShowImportantUpdate,
  renderImportantUpdateBanner: renderUpdatePrompt,
  fetchImportantUpdateManifest,
  getImportantUpdateManifest,
  checkForUpdate,
  renderUpdatePrompt,
  updateDownloadUrl,
});
