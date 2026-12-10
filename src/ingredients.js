export const MAX_INGREDIENTS = 50

const keyOf = (name) => name.replace(/\s+/g, '').toLowerCase()

export const createItem = (data) => ({
  id: crypto.randomUUID(),
  category: 'food',
  confidence: 'high',
  source: 'ai',
  ...data,
})

// 추가·수정 가능 여부. 문제가 있으면 안내 문구를 돌려준다.
export function checkName(items, name, editingId) {
  if (!name.trim()) return '재료 이름을 입력해 주세요.'
  if (items.some((item) => item.id !== editingId && keyOf(item.name) === keyOf(name))) return '이미 있는 재료예요.'
  if (!editingId && items.length >= MAX_INGREDIENTS) return `재료는 최대 ${MAX_INGREDIENTS}개까지예요.`
  return null
}
