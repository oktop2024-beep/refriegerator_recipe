// 추천 조건과 프로필 설정 병합.
// 알레르기 조건은 사용자가 모르게 사라지면 안 되므로, 직접 입력한 값은 항상 남긴다.

export const DEFAULT_OPTIONS = { servings: 2, maxTime: null, difficulty: null, diets: [], exclude: '', assumeBasics: true }

const splitTerms = (text) => text.split(/[,，\n]/).map((term) => term.trim()).filter(Boolean)

// profile: 객체 = 로그인, null = 사용자가 로그아웃함, undefined = 알 수 없음(아무것도 바꾸지 않음)
// applied: 직전에 프로필 때문에 "추가된" 값. 로그아웃하면 이것만 되돌린다.
export function applyProfile({ options, applied }, profile) {
  if (profile === undefined) return { options, applied }
  const signature = profile && JSON.stringify([profile.default_servings, profile.diet_tags, profile.allergies])
  if ((applied?.signature ?? null) === signature) return { options, applied }

  const diets = options.diets.filter((diet) => !applied?.diets.includes(diet))
  const terms = splitTerms(options.exclude).filter((term) => !applied?.terms.includes(term))

  if (!profile) {
    return { options: { ...options, diets, exclude: terms.join(', '), servings: DEFAULT_OPTIONS.servings }, applied: null }
  }

  const addedDiets = profile.diet_tags.filter((diet) => !diets.includes(diet))
  const addedTerms = profile.allergies.filter((term) => !terms.includes(term))
  return {
    options: {
      ...options,
      servings: profile.default_servings,
      diets: [...diets, ...addedDiets],
      exclude: [...terms, ...addedTerms].join(', '),
    },
    applied: { signature, diets: addedDiets, terms: addedTerms },
  }
}
