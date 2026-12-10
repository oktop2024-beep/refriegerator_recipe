import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../server/app.js'
import { fakeSupabase } from './fake-supabase.js'

const recipe = { title: '계란찜', difficulty: '쉬움', servings: 2, ingredients_have: [{ name: '계란' }], ingredients_need: [], steps: ['찐다'] }
const password = 'test-password-1'

async function start(supabase) {
  const server = createApp({ apiKey: 'k', baseUrl: 'http://model.test', supabase }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api`
  // 쿠키를 기억하는 간단한 클라이언트
  const client = () => {
    let cookie = ''
    return async (method, path, body, headers = {}) => {
      const response = await fetch(base + path, {
        method,
        headers: { cookie, ...(body && { 'Content-Type': 'application/json' }), ...headers },
        body: body && JSON.stringify(body),
      })
      const set = response.headers.getSetCookie()
      if (set.length) cookie = set.map((item) => item.split(';')[0]).join('; ')
      return { status: response.status, data: await response.json(), cookies: set }
    }
  }
  return { server, client }
}

async function login(client, email) {
  const call = client()
  await call('POST', '/auth/signup', { email, password })
  const result = await call('POST', '/auth/login', { email, password })
  return { call, result }
}

test('가입 → 로그인 → 저장 → 중복 → 메모 → 로그아웃', async () => {
  const { server, client } = await start(fakeSupabase())
  try {
    const { call, result } = await login(client, 'a@example.test')
    assert.ok(result.cookies.every((c) => /HttpOnly/.test(c) && /SameSite=Lax/.test(c)))
    assert.equal((await call('POST', '/recipes/saved', { recipe })).status, 201)
    assert.equal((await call('POST', '/recipes/saved', { recipe })).status, 409)
    const [saved] = (await call('GET', '/recipes/saved')).data.recipes
    const patched = await call('PATCH', `/recipes/saved/${saved.id}`, { memo: '맛있음', is_favorite: true })
    assert.equal(patched.data.recipe.memo, '맛있음')
    await call('POST', '/auth/logout', {})
    assert.equal((await call('GET', '/recipes/saved')).status, 401)
    assert.deepEqual((await call('GET', '/me')).data, { user: null })
  } finally {
    server.close()
  }
})

test('다른 사용자의 레시피는 404, 다른 출처의 요청은 403', async () => {
  const { server, client } = await start(fakeSupabase())
  try {
    const a = await login(client, 'a@example.test')
    const b = await login(client, 'b@example.test')
    await a.call('POST', '/recipes/saved', { recipe })
    const [saved] = (await a.call('GET', '/recipes/saved')).data.recipes
    assert.equal((await b.call('DELETE', `/recipes/saved/${saved.id}`)).status, 404)
    assert.equal((await b.call('PATCH', `/recipes/saved/${saved.id}`, { memo: 'x' })).status, 404)
    const forged = await a.call('POST', '/recipes/saved', { recipe }, { origin: 'http://evil.example' })
    assert.equal(forged.status, 403)
  } finally {
    server.close()
  }
})

test('프로필 검증과 계정 삭제', async () => {
  const supabase = fakeSupabase()
  const { server, client } = await start(supabase)
  try {
    const { call } = await login(client, 'a@example.test')
    assert.equal((await call('PUT', '/profile', { default_servings: 9 })).status, 400)
    await call('PUT', '/profile', { nickname: '요리왕', allergies: ['새우'], diet_tags: ['채식'], default_servings: 3 })
    assert.equal((await call('GET', '/me')).data.profile.default_servings, 3)
    assert.equal((await call('DELETE', '/account', { password: 'wrong-password' })).status, 400)
    assert.equal((await call('DELETE', '/account', { password })).status, 200)
    assert.equal(supabase.users.size, 0)
  } finally {
    server.close()
  }
})

test('인증 서버의 429·5xx 에는 세션 쿠키를 지우지 않는다', async () => {
  const supabase = fakeSupabase()
  const { server, client } = await start(supabase)
  try {
    const { call } = await login(client, 'a@example.test')
    const working = supabase.anon
    for (const [status, expected] of [[429, 429], [500, 503]]) {
      const failed = async () => ({ data: { user: null, session: null }, error: { status } })
      supabase.anon = () => ({ auth: { getUser: failed, refreshSession: failed } })
      const result = await call('GET', '/me')
      assert.equal(result.status, expected)
      assert.deepEqual(result.cookies, [])
    }
    supabase.anon = working
    assert.equal((await call('GET', '/me')).data.user.email, 'a@example.test')
  } finally {
    server.close()
  }
})

test('Supabase 설정이 없으면 로그인만 꺼진다', async () => {
  const { server, client } = await start(null)
  try {
    assert.deepEqual((await client()('GET', '/me')).data, { user: null })
    assert.equal((await client()('POST', '/auth/login', { email: 'a@example.test', password })).status, 503)
  } finally {
    server.close()
  }
})
