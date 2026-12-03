import { parseSession, sessionCookieParts, isLoginCookie } from "./session.js";

const origin = "https://chatgpt.com";
const panelUrl = chrome.runtime.getURL("index.html");

chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: panelUrl }));

async function loginCookies() {
  return (await chrome.cookies.getAll({ domain: "chatgpt.com" })).filter(isLoginCookie);
}

async function removeLoginCookies() {
  for (const cookie of await loginCookies()) {
    await chrome.cookies.remove({ url: `${origin}/`, name: cookie.name, storeId: cookie.storeId });
  }
}

async function restoreCookies(cookies) {
  for (const cookie of cookies) {
    await chrome.cookies.set({
      url: `${origin}/`, name: cookie.name, value: cookie.value, path: "/",
      ...(cookie.hostOnly ? {} : { domain: cookie.domain }),
      httpOnly: cookie.httpOnly, secure: cookie.secure, sameSite: cookie.sameSite,
      ...(cookie.expirationDate ? { expirationDate: cookie.expirationDate } : {}),
      storeId: cookie.storeId
    });
  }
}

// 只检查官网原生会话，返回布尔结果，不把身份资料或令牌发给面板。
async function checkLogin(expectedUserId) {
  const checkedAt = Date.now();
  try {
    const response = await fetch(`${origin}/api/auth/session`, {
      credentials: "include", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000)
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
      return { checkedAt, status: response.status, confirmed: false, loggedIn: false, accountMatches: null };
    }
    const data = await response.json();
    const loggedIn = Boolean(data?.accessToken && (data?.user?.id || data?.user?.email));
    return {
      checkedAt, status: response.status, confirmed: true, loggedIn,
      accountMatches: loggedIn && expectedUserId ? data.user.id === expectedUserId : null
    };
  } catch {
    return { checkedAt, status: null, confirmed: false, loggedIn: false, accountMatches: null };
  }
}

async function getState() {
  const cookies = await loginCookies();
  const state = await chrome.storage.session.get(["lastCheck", "importedAt"]);
  const expiries = cookies.map((cookie) => cookie.expirationDate).filter(Number.isFinite);
  return {
    cookieCount: cookies.length,
    expiresAt: expiries.length ? Math.min(...expiries) * 1000 : null,
    importedAt: state.importedAt ?? null,
    lastCheck: state.lastCheck ?? null
  };
}

export async function handleMessage(message, sender) {
  if (sender.url !== panelUrl || !message || typeof message.type !== "string") throw new Error("只能在插件登录面板中执行此操作。");
  if (message.type === "GET_STATE") return getState();
  if (message.type === "CHECK_LOGIN") {
    const { expectedUserId } = await chrome.storage.session.get("expectedUserId");
    await chrome.storage.session.set({ lastCheck: await checkLogin(expectedUserId) });
    return getState();
  }
  if (message.type === "IMPORT") {
    const { session, expiresAt } = parseSession(message.text);
    const previousCookies = await loginCookies();
    const expectedUserId = typeof session.user?.id === "string" ? session.user.id : null;
    let lastCheck;
    try {
      await removeLoginCookies();
      for (const part of sessionCookieParts(session.sessionToken)) {
        const cookie = await chrome.cookies.set({
          url: `${origin}/`, domain: ".chatgpt.com", path: "/", ...part,
          httpOnly: true, secure: true, sameSite: "lax", expirationDate: expiresAt / 1000
        });
        if (!cookie) throw new Error("cookie-write-failed");
      }
      lastCheck = await checkLogin(expectedUserId);
      if (lastCheck.confirmed && (!lastCheck.loggedIn || lastCheck.accountMatches === false)) throw new Error("session-not-accepted");
    } catch {
      await removeLoginCookies();
      await restoreCookies(previousCookies);
      throw new Error("官网未接受这份登录会话或 Cookie 写入失败，已还原导入前的登录状态。");
    }
    await chrome.storage.session.set({ expectedUserId, importedAt: Date.now(), lastCheck });
    const tab = await chrome.tabs.create({ url: `${origin}/` });
    await chrome.storage.session.set({ openedTabId: tab.id });
    return getState();
  }
  if (message.type === "OPEN") {
    await chrome.tabs.create({ url: `${origin}/` });
    return getState();
  }
  if (message.type === "LOGOUT") {
    const { openedTabId } = await chrome.storage.session.get("openedTabId");
    await removeLoginCookies();
    await chrome.storage.session.clear();
    if (openedTabId !== undefined) {
      try {
        const tab = await chrome.tabs.get(openedTabId);
        if (tab.url && new URL(tab.url).origin === origin) await chrome.tabs.reload(openedTabId);
      } catch { /* 已关闭的标签页不影响本机登录清理。 */ }
    }
    return getState();
  }
  throw new Error("未知操作。");
}

// 多个面板同时操作时顺序处理，避免会话分段的写入和退出互相交错。
let pending = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  pending = pending.catch(() => {}).then(() => handleMessage(message, sender));
  pending.then((data) => respond({ ok: true, data }), (error) => respond({ ok: false, error: error.message }));
  return true;
});
