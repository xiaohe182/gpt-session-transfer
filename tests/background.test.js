import test from 'node:test';
import assert from 'node:assert/strict';
import { COOKIE_NAME } from '../session.js';

let jar = [];
const store = {};
let failSetOnce = false;
let reply = { user: { id: 'synthetic-user', email: 'synthetic@example.invalid' }, accessToken: 'server-token' };
let status = 200;
const requests = [];
const opened = [];
globalThis.chrome = {
  runtime: { getURL: (file) => `chrome-extension://test/${file}`, onMessage: { addListener() {} } },
  action: { onClicked: { addListener() {} } },
  storage: { session: {
    get: async (keys) => Object.fromEntries((typeof keys === 'string' ? [keys] : keys).filter((key) => key in store).map((key) => [key, structuredClone(store[key])])),
    set: async (data) => Object.assign(store, structuredClone(data)),
    clear: async () => { for (const key of Object.keys(store)) delete store[key]; }
  } },
  cookies: {
    getAll: async () => structuredClone(jar),
    set: async (data) => {
      if (failSetOnce) { failSetOnce = false; throw new Error('synthetic-write-error'); }
      jar = jar.filter((cookie) => cookie.name !== data.name || cookie.domain !== data.domain || cookie.path !== data.path);
      const cookie = { storeId: '0', ...data };
      jar.push(cookie);
      return structuredClone(cookie);
    },
    remove: async ({ name }) => { jar = jar.filter((cookie) => !(cookie.name === name && cookie.domain.replace(/^\./, '') === 'chatgpt.com' && cookie.path === '/')); }
  },
  tabs: {
    create: async ({ url }) => { const tab = { id: opened.length + 1, url }; opened.push(tab); return tab; },
    get: async (id) => opened.find((tab) => tab.id === id),
    reload: async () => {}
  }
};
globalThis.fetch = async (url, init) => {
  requests.push({ url, init });
  return new Response(JSON.stringify(reply), { status, headers: { 'content-type': 'application/json' } });
};
const { handleMessage } = await import('../background.js');
const panel = { url: 'chrome-extension://test/index.html', tab: { id: 1 } };
const session = { sessionToken: 'a'.repeat(4359), accessToken: 'secret-synthetic-access-token', user: { id: 'synthetic-user' }, expires: '2030-01-01T00:00:00Z' };
const reset = () => { jar = []; for (const key of Object.keys(store)) delete store[key]; reply = { user: { id: 'synthetic-user' }, accessToken: 'server-token' }; status = 200; requests.length = 0; opened.length = 0; };

test('完整导入恢复 HttpOnly Cookie 并由官网原生接口验证，面板和内存摘要无令牌', async () => {
  reset();
  const state = await handleMessage({ type: 'IMPORT', text: JSON.stringify(session) }, panel);
  assert.equal(state.cookieCount, 2);
  assert.equal(state.lastCheck.loggedIn, true);
  assert.equal(state.lastCheck.accountMatches, true);
  assert.equal(opened[0].url, 'https://chatgpt.com/');
  assert.equal(jar.map((cookie) => cookie.value).join(''), session.sessionToken);
  assert.ok(jar.every((cookie) => cookie.httpOnly && cookie.secure && cookie.sameSite === 'lax' && cookie.path === '/' && cookie.expirationDate > Date.now() / 1000));
  assert.equal(requests[0].url, 'https://chatgpt.com/api/auth/session');
  assert.equal(requests[0].init.credentials, 'include');
  assert.equal(requests[0].init.headers, undefined);
  for (const value of [session.sessionToken, session.accessToken, 'server-token']) {
    assert.equal(JSON.stringify(state).includes(value), false);
    assert.equal(JSON.stringify(store).includes(value), false);
  }
});

test('会话被拒绝或账号不符时还原原本 Cookie，不打开错误账号', async () => {
  for (const serverReply of [{}, { accessToken: 'other-token', user: { id: 'other-user' } }]) {
    reset();
    const original = { name: COOKIE_NAME, value: 'previous-session', domain: '.chatgpt.com', path: '/', secure: true, httpOnly: true, sameSite: 'lax', storeId: '0' };
    jar = [original, { name: 'preference', value: 'keep', domain: '.chatgpt.com', path: '/' }];
    reply = serverReply;
    await assert.rejects(handleMessage({ type: 'IMPORT', text: JSON.stringify(session) }, panel), /已还原/);
    assert.equal(jar.find((cookie) => cookie.name === COOKIE_NAME).value, 'previous-session');
    assert.equal(jar.find((cookie) => cookie.name === 'preference').value, 'keep');
    assert.equal(opened.length, 0);
  }
});

test('写入失败可回滚；403 只标记待确认而不冒充登录成功', async () => {
  reset();
  jar = [{ name: COOKIE_NAME, value: 'previous-session', domain: '.chatgpt.com', path: '/', secure: true, httpOnly: true, sameSite: 'lax', storeId: '0' }];
  failSetOnce = true;
  await assert.rejects(handleMessage({ type: 'IMPORT', text: JSON.stringify(session) }, panel));
  assert.equal(jar[0].value, 'previous-session');
  reset();
  status = 403;
  const state = await handleMessage({ type: 'IMPORT', text: JSON.stringify(session) }, panel);
  assert.equal(state.lastCheck.confirmed, false);
  assert.equal(state.lastCheck.loggedIn, false);
  assert.equal(state.cookieCount, 2);
});

test('退出仅清理本机目标会话，面板以外的调用不能写入凭据', async () => {
  reset();
  await handleMessage({ type: 'IMPORT', text: JSON.stringify(session) }, panel);
  jar.push({ name: 'preference', value: 'keep', domain: '.chatgpt.com', path: '/' });
  jar.push({ name: COOKIE_NAME, value: 'keep-other-domain', domain: '.example.com', path: '/' });
  await assert.rejects(handleMessage({ type: 'LOGOUT' }, { url: 'https://chatgpt.com/' }));
  const state = await handleMessage({ type: 'LOGOUT' }, panel);
  assert.equal(state.cookieCount, 0);
  assert.equal(jar.length, 2);
  assert.equal(Object.keys(store).length, 0);
});
