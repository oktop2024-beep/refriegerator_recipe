import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../server/app.js'
import { parseRecipes, recommendRecipes, validateRecipeRequest, violates } from '../server/recipes.js'

const recipe = (title, have, need = []) => ({
  title,
  difficulty: '쉬움',
  cook_time_min: 10,
  ingredients_have: have.map((name) => ({ name })),
  ingredients_need: need.map((name) => ({ name })),
  steps: ['만든다'],
})
const content = (...recipes) => JSON.stringify({ recipes })
const request = (ingredients, options) => validateRecipeRequest({ ingredients, options })

test('보유/필요 구분을 실제 재료 목록으로 바로잡는다', () => {
  const { recipes } = parseRecipes(content(recipe('파스타', ['파스타', '소금'], ['달걀'])), request(['파', '계란']))
  assert.deepEqual(recipes[0].ingredients_have.map((i) => [i.name, i.basic]), [['소금', true], ['달걀', false]])
  assert.deepEqual(recipes[0].ingredients_need.map((i) => i.name), ['파스타'])
})

test('식단 제한과 제외 재료가 든 레시피는 뺀다', () => {
  const result = parseRecipes(
    content(recipe('치즈오믈렛', ['계란', '체다치즈']), recipe('계란찜', ['계란']), recipe('오이무침', ['오이'])),
    request(['계란', '오이'], { diets: ['유제품 제외'], exclude: '오이' }),
  )
  assert.deepEqual(result.recipes.map((r) => r.title), ['계란찜'])
  assert.equal(result.excludedCount, 2)
})

test('한 글자 제외어는 다른 단어에 걸리지 않는다', () => {
  const [stew] = parseRecipes(content(recipe('파스타', ['파스타'])), request(['파스타'])).recipes
  assert.equal(violates(stew, { diets: [], exclude: ['파'] }), false)
})

test('잘못된 요청은 거부한다', () => {
  assert.throws(() => request([]))
  assert.throws(() => request(['계란'], { servings: 9 }))
  assert.throws(() => request(['계란'], { diets: ['toString'] }))
})

test('API: 429 후 자동 재시도해 성공한다', async () => {
  let calls = 0
  const fetchImpl = async () =>
    calls++ === 0
      ? new Response('{}', { status: 429 })
      : new Response(JSON.stringify({ choices: [{ message: { content: content(recipe('계란찜', ['계란'])) } }] }))
  const server = createApp({ apiKey: 'k', baseUrl: 'http://model.test', fetchImpl, retryDelayMs: 1 }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/recipes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ingredients: ['계란'] }),
    })
    assert.equal(response.status, 200)
    assert.equal((await response.json()).recipes[0].title, '계란찜')
    assert.equal(calls, 2)
  } finally {
    server.close()
  }
})

const answer = (...recipes) => new Response(JSON.stringify({ choices: [{ message: { content: content(...recipes) } }] }))
const options = { apiKey: 'k', baseUrl: 'http://model.test' }

test('조리 순서에만 있는 기본 양념을 재료 목록에 채운다', () => {
  const raw = { ...recipe('계란말이', ['계란']), steps: ['식용유를 두르고 다진 마늘을 볶는다', '물기를 뺀다'] }
  const [result] = parseRecipes(content(raw), request(['계란'])).recipes
  assert.deepEqual(result.ingredients_have.map((i) => i.name).sort(), ['계란', '다진마늘', '식용유'])
})

test('3개 미만이면 한 번 더 생성해 합친다', async () => {
  const sent = []
  const batches = [[recipe('가', ['계란'])], [recipe('가', ['계란']), recipe('나', ['계란']), recipe('다', ['계란'])]]
  const fetchImpl = async (url, init) => {
    sent.push(JSON.parse(JSON.parse(init.body).messages[1].content).previousTitles)
    return answer(...batches[sent.length - 1])
  }
  const result = await recommendRecipes(request(['계란']), { ...options, fetchImpl })
  assert.deepEqual(result.recipes.map((r) => r.title), ['가', '나', '다'])
  assert.deepEqual(sent, [[], ['가']])
})

test('추가 호출이 실패해도 얻은 레시피는 돌려준다', async () => {
  let calls = 0
  const fetchImpl = async () => (calls++ ? new Response('{}', { status: 429 }) : answer(recipe('가', ['계란'])))
  const result = await recommendRecipes(request(['계란']), { ...options, fetchImpl })
  assert.equal(result.recipes.length, 1)
})
