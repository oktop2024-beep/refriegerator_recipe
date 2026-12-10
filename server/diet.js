// 식단·알레르기 필터와 보유 재료 판정.
// 단어 비교 방식이라 모든 재료를 걸러낼 수는 없다. 의심스러우면 제외하는 쪽을 택한다.

const words = (text) => text.split(' ')

const MEAT = words('고기 돼지 소고기 쇠고기 닭 오리 햄 베이컨 소시지 스팸 삼겹 목살 차돌 갈비 등심 사태 곱창 대창 순대 육포 족발 보쌈 사골 치킨 미트 라드 젤라틴 육수')
const FISH = words('생선 참치 연어 고등어 갈치 꽁치 삼치 명태 동태 황태 북어 코다리 대구살 광어 우럭 장어 멸치 액젓 어묵 맛살 명란 날치알 가쓰오 가다랑어 쯔유 까나리')
const SHELLFISH = words('조개 바지락 홍합 전복 가리비 꼬막 골뱅이 소라 생굴 굴소스')
const CRUSTACEAN = words('새우 꽃게 대게 홍게 게살 게장 게맛살 맛살 크래미 랍스터 가재 크랩 갑각류')
const SEAFOOD = [...FISH, ...SHELLFISH, ...CRUSTACEAN, ...words('해물 해산물 오징어 낙지 주꾸미 문어')]
const NUTS = words('견과 땅콩 아몬드 호두 캐슈 피스타치오 피칸 헤이즐넛 마카다미아 브라질너트 잣')
const DAIRY = words('우유 치즈 버터 크림 요거트 요구르트 연유 분유 휘핑 파마산 파르메산 모차렐라 모짜렐라 리코타 체다 마스카포네')
const EGG = words('계란 마요네즈 메추리알 지단 에그 난황 흰자 노른자 수란')
const GLUTEN = words('밀가루 통밀 밀면 빵 파스타 스파게티 마카로니 우동 라면 국수 소면 칼국수 수제비 만두 부침가루 튀김가루 또띠아 토르티야 크래커 시리얼 간장 고추장 된장 쌈장 춘장 짜장 카레 굴소스 쯔유')
const SOY = words('콩 대두 두부 두유 된장 간장 청국장 쌈장 유부 콩나물')

// 재료 이름에서만 확인하는 단어 (조리 설명에서는 다른 뜻으로 흔히 쓰인다)
const NAME_ONLY = words('안심 포크 비프')

export const DIETS = {
  채식: [...MEAT, ...SEAFOOD, ...NAME_ONLY],
  '글루텐 프리': GLUTEN,
  '견과류 제외': NUTS,
  '유제품 제외': DAIRY,
  '달걀 제외': EGG,
  '갑각류 제외': CRUSTACEAN,
}

// 이름에 금지 단어가 들어 있어도 해당하지 않는 식품
const SAFE = {
  채식: words('콩고기 식물성고기 식물성햄 식물성소시지 고기버섯 채소육수 야채육수 버섯육수 표고육수 표고버섯육수 다시마육수'),
  '글루텐 프리': words('쌀국수 쌀빵 쌀파스타 쌀가루 글루텐프리'),
  '유제품 제외': words('코코넛크림 코코넛밀크 코코넛우유 아몬드우유 아몬드밀크 귀리우유 오트밀크 땅콩버터 코코아버터 식물성크림 식물성버터'),
}

// 직접 입력한 분류어는 목록 전체로 넓힌다.
const GROUPS = [
  ['견과 견과류 너트', NUTS],
  ['갑각류', CRUSTACEAN],
  ['조개 조개류 패류', SHELLFISH],
  ['해산물 해물 어패류', SEAFOOD],
  ['생선 어류', FISH],
  ['고기 육류', MEAT],
  ['유제품 우유 유당', DAIRY],
  ['계란 난류 알류', EGG],
  ['밀 밀가루 글루텐', GLUTEN],
  ['콩 대두', SOY],
]

// 한 글자 단어는 다른 단어에 섞이기 쉬워 따로 정한다. (파 ≠ 파스타)
const SINGLE = {
  게: CRUSTACEAN.filter((word) => word.includes('게') || word === '크랩'),
  굴: words('생굴 굴소스 굴전'),
  파: words('대파 쪽파 실파 파채 파기름'),
  무: words('열무 총각무 무말랭이 무생채 단무지 무즙 무채'),
  김: words('김가루 구운김 김자반 조미김 김밥김'),
  배: words('배즙 배청'),
}

export const norm = (text) => text.replace(/\s+/g, '').toLowerCase().replaceAll('달걀', '계란')

function expand(term) {
  const key = norm(term)
  const group = GROUPS.find(([aliases]) => words(aliases).map(norm).includes(key))
  return [key, ...(group?.[1] ?? []), ...(SINGLE[key] ?? [])]
}

// 설명문에서는 "채소 육수"처럼 띄어 쓰기도 하므로 글자 사이 공백을 허용한다.
export const spaced = (word) => new RegExp([...norm(word)].join('\\s*'), 'g')
const without = (text, safe) => safe.reduce((rest, word) => rest.replace(spaced(word), '|'), text)

// 이름은 부분 일치, 한 글자 단어 중 따로 정한 것은 정확 일치
const inName = (name, term) => (term in SINGLE ? name === term : name.includes(term))

export function violates(recipe, { diets, exclude }) {
  const names = [recipe.title, ...[...recipe.ingredients_have, ...recipe.ingredients_need].map((item) => item.name)].map(norm)
  // 조리 순서·팁에만 등장하는 재료도 확인한다. 띄어쓰기는 유지해 단어가 붙어 걸리지 않게 한다.
  const prose = [recipe.summary, ...recipe.steps, recipe.tips].join(' \n ').toLowerCase().replaceAll('달걀', '계란')

  const rules = [
    ...diets.map((diet) => ({ terms: DIETS[diet], safe: SAFE[diet] ?? [] })),
    ...exclude.map((term) => ({ terms: expand(term), safe: [] })),
  ]

  return rules.some(({ terms, safe }) => {
    const cleanNames = names.map((name) => without(name, safe))
    const cleanProse = without(prose, safe)
    return terms.map(norm).some(
      (term) =>
        cleanNames.some((name) => inName(name, term)) ||
        // 설명문의 한 글자는 오탐이 많아 닭·햄·잣만, "라면"은 "~이라면" 때문에 제외
        ((term.length >= 2 || ['닭', '햄', '잣'].includes(term)) &&
          term !== '라면' &&
          !NAME_ONLY.includes(term) &&
          cleanProse.includes(term)),
    )
  })
}

// 보유 재료와 같은 것으로 보는 수식어. 고추 ≠ 고추장, 토마토 ≠ 토마토소스.
const PREFIXES = words('다진 썬 채썬 송송썬 슬라이스 삶은 데친 구운 볶은 익은 잘익은 신 냉동 신선한 깐 찬 체다 모차렐라 모짜렐라 슬라이스체다 배추')
const SUFFIXES = words('노른자 흰자 즙 채 슬라이스 조각')

const variantOf = (long, short) =>
  PREFIXES.some((prefix) => long === prefix + short) || SUFFIXES.some((suffix) => long === short + suffix)

export function sameFood(a, b) {
  const [x, y] = [a, b].map((text) => norm(text.replace(/\(.*?\)/g, '')))
  return x === y || variantOf(x, y) || variantOf(y, x)
}
