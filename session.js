export const COOKIE_NAME = "__Secure-next-auth.session-token";

export function parseSession(text, now = Date.now()) {
  if (typeof text !== "string" || text.length > 262144) throw new Error("请输入不超过 256 KB 的完整网页 JSON。");
  let session;
  try {
    session = JSON.parse(text.replace(/^\uFEFF/, "").trim());
  } catch {
    throw new Error("JSON 格式不正确，请复制网页返回的完整内容。");
  }
  if (!session || Array.isArray(session) || typeof session !== "object") throw new Error("网页内容必须是 JSON 对象。");
  if (typeof session.sessionToken !== "string" || session.sessionToken.length < 20 || !/^[A-Za-z0-9_.-]+$/.test(session.sessionToken)) {
    throw new Error("没有找到可用的 sessionToken，无法恢复官网登录。请复制包含 sessionToken 的完整网页 JSON。");
  }
  const expiresAt = typeof session.expires === "string" ? Date.parse(session.expires) : NaN;
  if (!Number.isFinite(expiresAt)) throw new Error("缺少有效的 expires，请复制完整网页 JSON。");
  if (expiresAt <= now) throw new Error("这份网页会话已到标注有效期，请从 A 电脑重新复制。");
  return { session, expiresAt };
}

// 登录会话可能超过单个 Cookie 的容量；官网按数字后缀合并各段。
export function sessionCookieParts(value) {
  const parts = value.match(/.{1,3800}/g);
  return parts.map((part, index) => ({ name: COOKIE_NAME + (parts.length > 1 ? `.${index}` : ""), value: part }));
}

export function isLoginCookie(cookie) {
  return cookie.domain.replace(/^\./, "") === "chatgpt.com" && cookie.path === "/"
    && (cookie.name === COOKIE_NAME || new RegExp(`^${COOKIE_NAME.replaceAll(".", "\\.")}\\.\\d+$`).test(cookie.name));
}
