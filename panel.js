const $ = (id) => document.getElementById(id);
const isExtension = Boolean(globalThis.chrome?.runtime?.id);
const controls = ["import", "clear-input", "choose-file", "refresh", "open", "logout"];
let busy = false;
let lastState = { cookieCount: 0, lastCheck: null };

function render(state) {
  lastState = state;
  const check = state.lastCheck;
  const loggedIn = check?.confirmed && check.loggedIn;
  $("login-state").textContent = !check ? "尚未检查" : loggedIn ? "官网已确认：当前浏览器已登录"
    : check.confirmed ? "官网当前未识别到已登录会话" : `暂未确认登录${check.status ? ` · HTTP ${check.status}` : " · 网络请求未完成"}`;
  $("account-state").textContent = check?.accountMatches === true ? "已与导入 JSON 的账号核对一致" : check?.accountMatches === false ? "官网返回账号与导入账号不一致" : "由 ChatGPT 官网实际返回结果确认";
  $("login-icon").textContent = loggedIn ? "✓" : check ? "!" : "○";
  $("login-icon").className = `state-icon${loggedIn ? " ok" : check ? " warn" : ""}`;
  $("cookie-state").textContent = state.cookieCount ? "网页登录凭据已保存在本机浏览器" : "未找到本机网页登录凭据";
  $("cookie-icon").textContent = state.cookieCount ? "✓" : "○";
  $("cookie-icon").className = `state-icon${state.cookieCount ? " ok" : ""}`;
  $("expiry").textContent = state.expiresAt ? `浏览器会话标注到期：${new Date(state.expiresAt).toLocaleString("zh-CN", { hour12: false })}` : "导入成功后，刷新网页即可沿用登录态";
  for (const id of ["open", "logout"]) $(id).disabled = !isExtension || busy || !state.cookieCount;
}

async function run(type) {
  if (!isExtension || busy) return;
  busy = true;
  for (const id of controls) $(id).disabled = true;
  $("notice").className = "";
  $("notice").textContent = type === "IMPORT" ? "正在恢复浏览器登录，并向官网确认…" : "正在处理…";
  try {
    const response = await chrome.runtime.sendMessage({ type, ...(type === "IMPORT" ? { text: $("session-input").value } : {}) });
    if (!response.ok) throw new Error(response.error);
    render(response.data);
    if (type === "IMPORT") {
      $("session-input").value = "";
      $("session-file").value = "";
      $("file-state").textContent = "";
      $("notice").textContent = response.data.lastCheck?.loggedIn ? "已恢复登录，并打开 ChatGPT。无需重新输入账号密码。" : "登录凭据已写入，ChatGPT 已打开；官网会话暂未确认，可在网页中查看结果。";
    } else {
      $("notice").textContent = ({ CHECK_LOGIN: "官网登录状态已更新。", OPEN: "已打开 ChatGPT。", LOGOUT: "已清除本机浏览器的登录 Cookie。" })[type];
    }
  } catch (error) {
    $("notice").className = "error";
    $("notice").textContent = error.message;
  } finally {
    busy = false;
    for (const id of controls) $(id).disabled = false;
    render(lastState);
  }
}

for (const [id, type] of Object.entries({ import: "IMPORT", refresh: "CHECK_LOGIN", open: "OPEN", logout: "LOGOUT" })) {
  $(id).addEventListener("click", () => run(type));
}
$("clear-input").addEventListener("click", () => {
  $("session-input").value = "";
  $("session-file").value = "";
  $("file-state").textContent = "";
});
$("choose-file").addEventListener("click", () => $("session-file").click());
$("session-file").addEventListener("change", async () => {
  const file = $("session-file").files[0];
  if (!file) return;
  try {
    if (file.size > 262144) throw new Error("文件不能超过 256 KB。");
    $("session-input").value = await file.text();
    $("file-state").textContent = "文件已读取，点击下方导入即可";
    $("notice").className = "";
    $("notice").textContent = "完整文件已读取到本机输入框。";
  } catch (error) {
    $("notice").className = "error";
    $("notice").textContent = error.message;
  }
});
if (isExtension) run("CHECK_LOGIN");
else {
  $("mode").textContent = "界面预览";
  $("notice").textContent = "当前为界面预览。请在 Chrome / Edge 加载扩展后导入会话。";
  $("session-input").disabled = true;
  for (const id of controls) $(id).disabled = true;
}
