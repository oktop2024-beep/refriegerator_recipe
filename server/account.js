// 인증·프로필·저장 레시피 API (Supabase)
import { createHash } from 'node:crypto'
import express from 'express'
import { ApiError } from './openrouter.js'
import { DIETS, isUsableRecipe, sanitizeRecipe } from './recipes.js'

const MAX_SAVED = 200
const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const DEFAULT_PROFILE = { nickname: null, allergies: [], diet_tags: [], default_servings: 2 }
const PROFILE_COLUMNS = 'nickname, allergies, diet_tags, default_servings'
const RECIPE_COLUMNS = 'id, title, recipe_json, source_ingredients, memo, is_favorite, created_at'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const fail = (status, message) => {
  throw new ApiError(status, message)
}

// Supabase Auth 오류 코드 → 사용자 안내
function authFail(error, fallback) {
  const known = {
    invalid_credentials: [401, '이메일 또는 비밀번호가 올바르지 않아요.'],
    email_not_confirmed: [401, '메일함의 확인 링크를 먼저 눌러 주세요.'],
    weak_password: [400, '더 안전한 비밀번호를 사용해 주세요.'],
    same_password: [400, '이전과 다른 비밀번호를 입력해 주세요.'],
    email_address_invalid: [400, '사용할 수 없는 이메일 주소예요.'],
    email_address_not_authorized: [400, '이 주소로는 확인 메일을 보낼 수 없어요. 관리자에게 문의해 주세요.'],
    over_email_send_rate_limit: [429, '확인 메일 발송 한도를 넘었어요. 나중에 다시 시도해 주세요.'],
    over_request_rate_limit: [429, '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.'],
    signup_disabled: [403, '지금은 가입할 수 없어요.'],
  }[error.code]
  if (known) fail(...known)
  console.error('Supabase Auth 오류:', error.code ?? error.status)
  fail(502, fallback)
}

function dbCheck(error) {
  if (!error) return
  console.error('Supabase DB 오류:', error.code)
  fail(502, '저장소에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.')
}

function readCookies(req) {
  const cookies = {}
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=')
    if (at > 0) cookies[part.slice(0, at).trim()] = part.slice(at + 1).trim()
  }
  return cookies
}

const cookieOptions = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/api' })

function setSession(req, res, session) {
  res.cookie('sb_at', session.access_token, { ...cookieOptions(req), maxAge: WEEK_MS })
  res.cookie('sb_rt', session.refresh_token, { ...cookieOptions(req), maxAge: WEEK_MS })
}

function clearSession(req, res) {
  res.clearCookie('sb_at', cookieOptions(req))
  res.clearCookie('sb_rt', cookieOptions(req))
}

function credentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fail(400, '이메일 형식을 확인해 주세요.')
  if (password.length < 8 || password.length > 72) fail(400, '비밀번호는 8~72자여야 해요.')
  return { email, password }
}

function validateProfile(body) {
  const { nickname = null, allergies = [], diet_tags = [], default_servings = 2 } = body ?? {}
  const name = typeof nickname === 'string' && nickname.trim() ? nickname.trim() : null
  if (name && (name.length < 2 || name.length > 20)) fail(400, '닉네임은 2~20자예요.')
  if (!Array.isArray(allergies) || !allergies.every((item) => typeof item === 'string')) fail(400, '잘못된 요청입니다.')
  const terms = [...new Set(allergies.map((item) => item.trim()).filter(Boolean))]
  // 2단계 "제외할 재료"(200자)에 그대로 들어가므로 합친 길이를 제한한다.
  if (terms.some((item) => item.length > 20) || terms.join(', ').length > 200) fail(400, '알레르기 재료가 너무 길어요.')
  if (!Array.isArray(diet_tags) || !diet_tags.every((tag) => Object.hasOwn(DIETS, tag))) fail(400, '식단 값이 올바르지 않아요.')
  if (!Number.isInteger(default_servings) || default_servings < 1 || default_servings > 6) fail(400, '인원수는 1~6명이에요.')
  return { nickname: name, allergies: terms, diet_tags: [...new Set(diet_tags)], default_servings }
}

const dedupeKey = (recipe) => {
  const names = [...recipe.ingredients_have, ...recipe.ingredients_need].map((item) => item.name.replace(/\s+/g, '')).sort()
  return createHash('sha256').update(JSON.stringify([recipe.title.replace(/\s+/g, ''), names])).digest('hex')
}

export function accountRoutes({ supabase, authLimit }) {
  const router = express.Router()
  const json = express.json({ limit: '100kb' })

  const ready = (req, res, next) => (supabase ? next() : next(new ApiError(503, '로그인 기능이 설정되지 않았어요.')))

  // 다른 사이트에서 보낸 변경 요청 차단 (CSRF)
  const sameOrigin = (req, res, next) => {
    const { origin, host } = req.headers
    if (req.method !== 'GET' && origin && URL.parse(origin)?.host !== host) fail(403, '허용되지 않은 요청입니다.')
    next()
  }

  // 쿠키의 토큰을 검증하고, 만료됐으면 refresh 한다. 로그인 상태가 아니면 null.
  async function currentSession(req, res) {
    const { sb_at: access, sb_rt: refresh } = readCookies(req)
    if (!access && !refresh) return null
    // 일시 장애(연결 실패, 429, 5xx)는 로그아웃으로 처리하지 않고 쿠키를 남긴다.
    const checkAvailable = (error) => {
      if (error?.status === 429) fail(429, '요청이 많아 로그인 확인이 지연되고 있어요. 잠시 후 다시 시도해 주세요.')
      if (error && (!error.status || error.status >= 500)) fail(503, '인증 서버에 연결하지 못했어요.')
    }
    if (access) {
      const { data, error } = await supabase.anon().auth.getUser(access)
      if (data?.user) return { user: data.user, access, refresh }
      checkAvailable(error)
    }
    if (refresh) {
      const { data, error } = await supabase.anon().auth.refreshSession({ refresh_token: refresh })
      if (data?.session) {
        setSession(req, res, data.session)
        return { user: data.user, access: data.session.access_token, refresh: data.session.refresh_token }
      }
      checkAvailable(error)
    }
    clearSession(req, res)
    return null
  }

  const requireUser = async (req, res, next) => {
    const session = await currentSession(req, res)
    if (!session) fail(401, '로그인이 필요해요.')
    req.session = session
    req.db = supabase.asUser(session.access)
    next()
  }

  const loadProfile = async (db, userId) => {
    const { data, error } = await db.from('profiles').select(PROFILE_COLUMNS).eq('user_id', userId).maybeSingle()
    dbCheck(error)
    return data ?? DEFAULT_PROFILE
  }

  const guard = [ready, sameOrigin]
  const member = [...guard, requireUser]

  router.get('/me', async (req, res) => {
    const session = supabase && (await currentSession(req, res))
    if (!session) return res.json({ user: null })
    const profile = await loadProfile(supabase.asUser(session.access), session.user.id)
    res.json({ user: { email: session.user.email }, profile })
  })

  router.post('/auth/signup', guard, authLimit, json, async (req, res) => {
    const { data, error } = await supabase.anon().auth.signUp({
      ...credentials(req.body),
      options: { emailRedirectTo: supabase.appUrl },
    })
    // 이미 가입된 주소인지 드러내지 않는다.
    if (error && error.code !== 'user_already_exists') authFail(error, '가입에 실패했어요.')
    if (data?.session) setSession(req, res, data.session)
    res.json({ needsConfirmation: !data?.session })
  })

  router.post('/auth/login', guard, authLimit, json, async (req, res) => {
    const { data, error } = await supabase.anon().auth.signInWithPassword(credentials(req.body))
    if (error) authFail(error, '로그인에 실패했어요.')
    setSession(req, res, data.session)
    res.json({ ok: true })
  })

  router.post('/auth/logout', guard, async (req, res) => {
    const { sb_at: access } = readCookies(req)
    // 서버 세션 해제에 실패해도 쿠키는 지운다.
    if (access) await supabase.admin().auth.admin.signOut(access, 'local').catch(() => {})
    clearSession(req, res)
    res.json({ ok: true })
  })

  router.put('/auth/password', member, authLimit, json, async (req, res) => {
    const { email } = req.session.user
    const current = credentials({ email, password: req.body?.currentPassword })
    const next = credentials({ email, password: req.body?.newPassword })
    const client = supabase.anon()
    const signIn = await client.auth.signInWithPassword(current)
    if (signIn.error) fail(400, '현재 비밀번호가 올바르지 않아요.')
    const { error } = await client.auth.updateUser({ password: next.password })
    if (error) authFail(error, '비밀번호를 바꾸지 못했어요.')
    setSession(req, res, signIn.data.session)
    res.json({ ok: true })
  })

  router.get('/profile', member, async (req, res) => {
    res.json({ profile: await loadProfile(req.db, req.session.user.id) })
  })

  router.put('/profile', member, json, async (req, res) => {
    const row = { ...validateProfile(req.body), user_id: req.session.user.id, updated_at: new Date().toISOString() }
    const { data, error } = await req.db.from('profiles').upsert(row).select(PROFILE_COLUMNS).single()
    dbCheck(error)
    res.json({ profile: data })
  })

  // 계정 삭제는 비밀번호를 다시 확인한다. 프로필·레시피는 cascade 로 삭제된다.
  router.delete('/account', member, authLimit, json, async (req, res) => {
    const { email, id } = req.session.user
    const { error: wrong } = await supabase.anon().auth.signInWithPassword(credentials({ email, password: req.body?.password }))
    if (wrong) fail(400, '비밀번호가 올바르지 않아요.')
    const { error } = await supabase.admin().auth.admin.deleteUser(id)
    if (error) authFail(error, '계정을 삭제하지 못했어요.')
    clearSession(req, res)
    res.json({ ok: true })
  })

  router.get('/recipes/saved', member, async (req, res) => {
    const { data, error } = await req.db
      .from('saved_recipes')
      .select(RECIPE_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(MAX_SAVED)
    dbCheck(error)
    res.json({ recipes: data })
  })

  router.post('/recipes/saved', member, json, async (req, res) => {
    const raw = req.body?.recipe
    const servings = Number.isInteger(raw?.servings) && raw.servings >= 1 && raw.servings <= 6 ? raw.servings : 2
    const recipe = sanitizeRecipe(raw, servings)
    if (!isUsableRecipe(recipe)) fail(400, '저장할 수 없는 레시피예요.')
    const source = (Array.isArray(req.body?.sourceIngredients) ? req.body.sourceIngredients : [])
      .filter((name) => typeof name === 'string')
      .slice(0, 50)
      .map((name) => name.slice(0, 30))

    const { count, error: countError } = await req.db.from('saved_recipes').select('id', { count: 'exact', head: true })
    dbCheck(countError)
    if (count >= MAX_SAVED) fail(409, `레시피는 ${MAX_SAVED}개까지 저장할 수 있어요. 안 쓰는 것을 지워 주세요.`)

    const { error } = await req.db.from('saved_recipes').insert({
      user_id: req.session.user.id,
      title: recipe.title,
      recipe_json: recipe,
      source_ingredients: source,
      dedupe_key: dedupeKey(recipe),
    })
    if (error?.code === '23505') fail(409, '이미 저장한 레시피예요.')
    dbCheck(error)
    res.status(201).json({ ok: true })
  })

  const recipeId = (req) => (UUID.test(req.params.id) ? req.params.id : fail(404, '레시피를 찾을 수 없어요.'))

  router.patch('/recipes/saved/:id', member, json, async (req, res) => {
    const id = recipeId(req)
    const patch = {}
    const { memo, is_favorite } = req.body ?? {}
    if (typeof memo === 'string' && memo.length <= 500) patch.memo = memo
    if (typeof is_favorite === 'boolean') patch.is_favorite = is_favorite
    if (Object.keys(patch).length === 0) fail(400, '메모는 500자 이하여야 해요.')
    // RLS 때문에 남의 레시피는 0행 → 404
    const { data, error } = await req.db.from('saved_recipes').update(patch).eq('id', id).select(RECIPE_COLUMNS)
    dbCheck(error)
    if (!data.length) fail(404, '레시피를 찾을 수 없어요.')
    res.json({ recipe: data[0] })
  })

  router.delete('/recipes/saved/:id', member, async (req, res) => {
    const { data, error } = await req.db.from('saved_recipes').delete().eq('id', recipeId(req)).select('id')
    dbCheck(error)
    if (!data.length) fail(404, '레시피를 찾을 수 없어요.')
    res.json({ ok: true })
  })

  return router
}
