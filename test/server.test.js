import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../server/app.js'
import { parseIngredients } from '../server/ingredients.js'

const png = `data:image/png;base64,${Buffer.from('\x89PNG\r\n\x1a\n', 'latin1').toString('base64')}`
const reply = (content, status = 200) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status })

async function post(fetchImpl, body) {
  const server = createApp({ apiKey: 'test-key', baseUrl: 'http://model.test', fetchImpl }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/ingredients`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return { status: response.status, data: await response.json() }
  } finally {
    server.close()
  }
}

test('코드블록으로 감싼 JSON을 읽고 중복을 제거한다', () => {
  const result = parseIngredients('```json\n{"ingredients":[{"name":"계란"},{"name":" 계 란 "},{"name":""}]}\n```')
  assert.deepEqual(result, [{ name: '계란', category: 'food', confidence: 'high' }])
})

test('content가 null이면 1회 재시도한다', async () => {
  let calls = 0
  const result = await post(async () => reply(calls++ ? '{"ingredients":[{"name":"우유"}]}' : null), { image: png })
  assert.equal(calls, 2)
  assert.equal(result.status, 200)
  assert.equal(result.data.ingredients[0].name, '우유')
})

test('두 번 모두 실패하면 502', async () => {
  const result = await post(async () => reply('모르겠어요'), { image: png })
  assert.equal(result.status, 502)
})

test('모델의 429는 그대로 429', async () => {
  const result = await post(async () => reply(null, 429), { image: png })
  assert.equal(result.status, 429)
})

test('이미지가 아니면 모델을 호출하지 않고 400', async () => {
  const mustNotCall = async () => assert.fail('호출되면 안 됨')
  assert.equal((await post(mustNotCall, { image: 'data:text/plain;base64,aGk=' })).status, 400)
  assert.equal((await post(mustNotCall, { image: 'data:image/png;base64,aGVsbG8=' })).status, 400)
})
