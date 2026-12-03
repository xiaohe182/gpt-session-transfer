import test from 'node:test';
import assert from 'node:assert/strict';
import { COOKIE_NAME, parseSession, sessionCookieParts, isLoginCookie } from '../session.js';

const sample = { sessionToken: 'synthetic-session-token-for-tests', accessToken: 'synthetic-access-token', expires: '2030-01-01T00:00:00Z' };

test('网页登录导入必须有 sessionToken 和未过期的会话期限', () => {
  assert.deepEqual(parseSession('\uFEFF' + JSON.stringify(sample), Date.parse('2029-01-01T00:00:00Z')).session, sample);
  for (const value of ['', 'null', '[]', JSON.stringify({ accessToken: 'synthetic-access-token' }), JSON.stringify({ ...sample, sessionToken: 'bad;cookie=value' }), JSON.stringify({ ...sample, expires: '2000-01-01' })]) {
    assert.throws(() => parseSession(value));
  }
});

test('长会话 Cookie 分段能按名称顺序原样恢复，短值不加数字后缀', () => {
  const value = 'a'.repeat(4359);
  const parts = sessionCookieParts(value);
  assert.deepEqual(parts.map((part) => part.name), [`${COOKIE_NAME}.0`, `${COOKIE_NAME}.1`]);
  assert.equal(parts.map((part) => part.value).join(''), value);
  assert.ok(parts.every((part) => part.value.length <= 3800));
  assert.equal(sessionCookieParts(sample.sessionToken)[0].name, COOKIE_NAME);
});

test('只操作官网根路径的对应会话 Cookie，不触及偏好或其他域', () => {
  for (const name of [COOKIE_NAME, `${COOKIE_NAME}.0`, `${COOKIE_NAME}.12`]) assert.ok(isLoginCookie({ name, domain: '.chatgpt.com', path: '/' }));
  for (const cookie of [
    { name: 'oai-did', domain: '.chatgpt.com', path: '/' },
    { name: COOKIE_NAME, domain: '.example.com', path: '/' },
    { name: COOKIE_NAME, domain: '.auth.chatgpt.com', path: '/' },
    { name: `${COOKIE_NAME}.backup`, domain: '.chatgpt.com', path: '/' },
    { name: COOKIE_NAME, domain: '.chatgpt.com', path: '/other' }
  ]) assert.equal(isLoginCookie(cookie), false);
});
