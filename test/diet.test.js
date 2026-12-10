import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sameFood, violates } from '../server/diet.js'

const recipe = (name, step = '만든다') => ({
  title: '요리',
  summary: '',
  tips: '',
  steps: [step],
  ingredients_have: [{ name }],
  ingredients_need: [],
})
const hit = (name, { diets = [], exclude = [] }, step) => violates(recipe(name, step), { diets, exclude })

test('채식에서 고기·해산물 가공품을 거른다', () => {
  for (const name of ['삼겹살', '목살', '차돌박이', '고등어', '바지락', '굴소스', '멸치액젓']) {
    assert.ok(hit(name, { diets: ['채식'] }), name)
  }
})

test('직접 입력한 한 글자·분류어를 넓혀서 거른다', () => {
  const cases = [['꽃게', '게'], ['게맛살', '게'], ['밀가루', '밀'], ['콩가루', '콩'], ['두부', '콩'], ['굴소스', '굴'], ['아몬드', '견과류'], ['대파', '파'], ['치즈', '우유']]
  for (const [name, term] of cases) assert.ok(hit(name, { exclude: [term] }), `${term} → ${name}`)
})

test('조리 순서에만 나오는 재료도 거른다', () => {
  assert.ok(hit('감자', { diets: ['유제품 제외'] }, '팬에 버터를 두른다'))
  assert.ok(hit('감자', { exclude: ['새우'] }, '새우를 넣는다'))
})

test('흔한 오탐은 통과시킨다', () => {
  assert.equal(hit('콩고기', { diets: ['채식'] }), false)
  assert.equal(hit('코코넛크림', { diets: ['유제품 제외'] }), false)
  assert.equal(hit('쌀국수', { diets: ['글루텐 프리'] }), false)
  assert.equal(hit('감자', { diets: ['글루텐 프리'] }, '매운 것을 좋아한다면 고춧가루를, 취향이라면 후추를'), false)
  assert.equal(hit('감자', { exclude: ['게'] }, '노릇하게 맛있게 굽는다'), false)
  assert.equal(hit('파스타', { exclude: ['파'] }), false)
})

test('보유 재료 판정은 다른 식품을 같은 것으로 보지 않는다', () => {
  for (const [a, b] of [['고추장', '고추'], ['고추기름', '고추'], ['토마토소스', '토마토'], ['사과식초', '사과'], ['땅콩버터', '버터'], ['아몬드우유', '우유']]) {
    assert.equal(sameFood(a, b), false, `${a} ≠ ${b}`)
  }
  for (const [a, b] of [['다진 양파', '양파'], ['체다치즈', '치즈'], ['삶은 달걀', '계란'], ['계란 노른자', '계란'], ['레몬즙', '레몬'], ['배추김치', '김치'], ['양파(중간 크기)', '양파']]) {
    assert.ok(sameFood(a, b), `${a} = ${b}`)
  }
})

test('채식에서 육수는 거르고 채소 육수는 통과시킨다', () => {
  assert.ok(hit('감자', { diets: ['채식'] }, '찬 육수를 넣는다'))
  assert.equal(hit('채소육수', { diets: ['채식'] }, '채소 육수를 붓는다'), false)
})
