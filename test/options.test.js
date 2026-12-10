import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyProfile, DEFAULT_OPTIONS } from '../src/options.js'

const profile = (allergies = [], diet_tags = []) => ({ allergies, diet_tags, default_servings: 3 })
const typed = { options: { ...DEFAULT_OPTIONS, exclude: '땅콩', diets: ['채식'] }, applied: null }

test('빈 프로필로 로그인해도 직접 입력한 제외 재료가 남는다', () => {
  const next = applyProfile(typed, profile())
  assert.equal(next.options.exclude, '땅콩')
  assert.deepEqual(next.options.diets, ['채식'])
})

test('프로필 값은 합치고, 로그아웃하면 프로필이 더한 값만 뺀다', () => {
  const signedIn = applyProfile(typed, profile(['새우', '땅콩'], ['채식', '달걀 제외']))
  assert.equal(signedIn.options.exclude, '땅콩, 새우')
  assert.deepEqual(signedIn.options.diets, ['채식', '달걀 제외'])
  const signedOut = applyProfile(signedIn, null)
  assert.equal(signedOut.options.exclude, '땅콩')
  assert.deepEqual(signedOut.options.diets, ['채식'])
})

test('로그인 상태를 알 수 없으면 조건을 바꾸지 않는다', () => {
  const signedIn = applyProfile(typed, profile(['새우']))
  assert.deepEqual(applyProfile(signedIn, undefined), signedIn)
})
