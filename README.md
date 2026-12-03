# gpt-session-transfer

用 Chrome 插件把浏览器里的 GPT 会话转到本地登录。

把 A 电脑在 `https://chatgpt.com/api/auth/session` 看到的完整网页 JSON 导入 B 电脑，让 B 电脑浏览器恢复原生 ChatGPT 登录，无需重新输入账号密码。

本版本使用 JSON 中的 `sessionToken` 恢复真实登录 Cookie。包含完整字段的用户会话已完成真实无头浏览器验证；详细结果见 [实测报告](REAL-SESSION-TEST.md)。

## 使用方法

1. 解压 `chatgpt-session-lab-v0.2.0.zip`。
2. 在 Chrome 打开 `chrome://extensions`，或在 Edge 打开 `edge://extensions`，开启开发者模式。
3. 点击“加载已解压的扩展程序”，选择包含 `manifest.json` 的解压目录。如果已加载旧目录，更新文件后点击扩展卡片上的重新加载。
4. 点击扩展图标，打开“ChatGPT 登录导入”。
5. 粘贴 A 电脑的完整网页 JSON，或点击“选择 .txt / .json 文件”读取本地文件。
6. 点击“导入并登录 ChatGPT”。插件恢复本机登录 Cookie，向官网确认账号，再自动打开 ChatGPT。
7. 已经打开的旧 ChatGPT 页面可刷新后使用。“检查登录”会重新请求官网原生会话接口。

需要完整 JSON 中包含 `sessionToken` 和有效的 `expires`。只有 `accessToken` 的内容会明确提示无法恢复网页登录。

## 登录保持与退出

- 登录 Cookie 由浏览器正常保存，网页刷新和浏览器重新启动后可以继续使用；最终有效性由官网控制，撤销或过期的会话需要重新导入。
- 导入后不需要保持插件面板打开。插件不在官网注入脚本，也不接管请求。
- “清空输入”只清空面板中的文件和文字，不会退出登录。
- “退出本机登录”只清除本机浏览器的对应登录 Cookie，不调用远程退出接口。
- 导入会切换当前浏览器配置中的 ChatGPT 账号。不同账号需要隔离时，可使用不同浏览器配置。

## 结果判断

- “官网已确认：当前浏览器已登录”：官网原生 `/api/auth/session` 返回已认证会话。
- “已与导入 JSON 的账号核对一致”：官网返回的用户 ID 与导入会话一致。
- 若官网拒绝该会话或返回不同账号，插件会还原导入前的登录 Cookie。
- 若网络或验证页面使检查暂时无法完成，面板显示待确认，不会将其标为登录成功。

## 数据与权限

只申请 `cookies`、`storage` 和 `https://chatgpt.com/*` 站点访问。原始 JSON 不会被插件写入文件、local/sync 存储或发送给第三方；其中的登录凭据会写入本机浏览器的安全 HttpOnly Cookie。插件的内存存储只保留核对所需的用户 ID 和不含令牌的状态摘要，面板不显示身份原文。

长 `sessionToken` 按 Cookie 容量分段写入；更换账号前清理旧分段。所有网络请求只发往 ChatGPT 官网。

## 本地验证

无需安装依赖，Node.js 22+：

```powershell
cd gpt-session-transfer
npm test
```

自动化检查覆盖分段 Cookie、会话有效期、导入后官网核对、失败回滚、账号一致性和本机退出范围。真实账号测试使用独立浏览器配置，测试后已清理；安装包不包含用户的 `test.txt` 或任何真实令牌。
