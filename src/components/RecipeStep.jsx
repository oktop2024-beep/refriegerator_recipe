import { useEffect, useRef, useState } from 'react'
import { DIETS } from '../diets.js'
import { applyProfile, DEFAULT_OPTIONS } from '../options.js'
import RecipeDetail from './RecipeDetail.jsx'

const STORAGE_KEY = 'fridge:recipes'

function loadSaved() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY))
    if (saved?.options) return saved
  } catch {
    // 저장값이 깨졌으면 새로 시작
  }
  return { options: DEFAULT_OPTIONS, result: null, seen: [] }
}

export default function RecipeStep({ hidden, ingredients, profile, onBack, onSave }) {
  // result: { recipes, excludedCount, key } · seen: 이미 추천받은 제목
  const [saved, setSaved] = useState(loadSaved)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState(null)
  const busy = useRef(false)
  const { options, result, seen } = saved
  const key = JSON.stringify([ingredients, options])
  const stale = result && result.key !== key

  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(saved))
  }, [saved])

  useEffect(() => {
    setSaved((current) => {
      const next = applyProfile(current, profile)
      return next.options === current.options ? current : { ...current, ...next }
    })
  }, [profile])

  const setOption = (name, value) =>
    setSaved((current) => ({ ...current, options: { ...current.options, [name]: value } }))

  async function generate() {
    if (busy.current) return
    busy.current = true
    setLoading(true)
    setError(null)
    try {
      const response = await fetch('/api/recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ingredients, options, previousTitles: seen }),
        signal: AbortSignal.timeout(200_000), // 서버의 자동 재시도 1회까지 기다림
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !Array.isArray(data.recipes)) throw new Error(data.error || '레시피 생성에 실패했어요.')
      setSaved((current) => ({
        ...current,
        result: { ...data, key },
        seen: [...current.seen, ...data.recipes.map((recipe) => recipe.title)].slice(-30),
      }))
    } catch (failure) {
      setError(
        failure.name === 'TimeoutError' ? '응답 시간이 초과됐어요.'
          : failure instanceof TypeError ? '서버에 연결하지 못했어요.'
            : failure.message,
      )
    } finally {
      busy.current = false
      setLoading(false)
    }
  }

  const select = (name, label, choices) => (
    <label>
      {label}
      <select value={options[name] ?? ''} disabled={loading} onChange={(event) => setOption(name, choices[event.target.selectedIndex][0])}>
        {choices.map(([value, text]) => (
          <option key={text} value={value ?? ''}>{text}</option>
        ))}
      </select>
    </label>
  )

  return (
    <main className="recipe-step" hidden={hidden}>
      <section className="card" aria-labelledby="option-title">
        <h2 id="option-title">추천 조건</h2>
        <p className="notice">
          재료 {ingredients.length}개: {ingredients.join(', ') || '없음'}
        </p>
        <button type="button" onClick={onBack}>← 재료 수정하러 가기</button>

        <div className="options">
          {select('servings', '인원수', [1, 2, 3, 4, 5, 6].map((n) => [n, `${n}명`]))}
          {select('maxTime', '최대 조리시간', [[null, '제한 없음'], [15, '15분'], [30, '30분'], [60, '60분']])}
          {select('difficulty', '난이도', [[null, '상관없음'], ['쉬움', '쉬움'], ['보통', '보통'], ['어려움', '어려움']])}
        </div>
        <fieldset disabled={loading}>
          <legend>식단 제한·알레르기</legend>
          {DIETS.map((diet) => (
            <label key={diet} className="check">
              <input
                type="checkbox"
                checked={options.diets.includes(diet)}
                onChange={(event) =>
                  setOption('diets', event.target.checked ? [...options.diets, diet] : options.diets.filter((d) => d !== diet))
                }
              />
              {diet}
            </label>
          ))}
          <input
            className="wide"
            value={options.exclude}
            maxLength={400}
            placeholder="제외할 재료 (쉼표로 구분)"
            aria-label="제외할 재료"
            onChange={(event) => setOption('exclude', event.target.value)}
          />
        </fieldset>
        <label className="check">
          <input
            type="checkbox"
            checked={options.assumeBasics}
            disabled={loading}
            onChange={(event) => setOption('assumeBasics', event.target.checked)}
          />
          기본 양념(소금·간장·식용유 등)은 있다고 가정
        </label>

        {ingredients.length > 0 && ingredients.length <= 2 && (
          <p className="notice">재료가 적어 추가로 필요한 재료가 많을 수 있어요.</p>
        )}
        <div className="actions">
          <button type="button" className="primary" disabled={loading || ingredients.length === 0} onClick={generate}>
            {result ? '다시 추천받기' : '레시피 생성'}
          </button>
        </div>
      </section>

      <section aria-label="추천 레시피" aria-live="polite">
        {loading && (
          <p className="card notice loading">
            <span className="spinner" aria-hidden="true" /> 레시피를 만드는 중… 최대 2~3분 걸릴 수 있어요.
          </p>
        )}
        {error && (
          <p className="card notice failed" role="alert">
            {error} <button type="button" onClick={generate}>다시 시도</button>
          </p>
        )}
        {!result && !loading && !error && <p className="card notice">조건을 고르고 "레시피 생성"을 눌러 주세요.</p>}
        {stale && !loading && (
          <p className="notice">아래는 이전 재료·조건으로 만든 결과예요. "다시 추천받기"를 눌러 주세요.</p>
        )}
        {result && result.recipes.length < 3 && (
          <p className="notice">조건에 맞는 레시피가 {result.recipes.length}개만 나왔어요. 조건을 바꾸거나 다시 추천받아 보세요.</p>
        )}
        {result?.excludedCount > 0 && (
          <p className="notice">식단 제한에 걸린 레시피 {result.excludedCount}개는 제외했어요.</p>
        )}
        {options.diets.length + options.exclude.trim().length > 0 && result && (
          <p className="notice">AI 추천이므로 알레르기 재료는 직접 한 번 더 확인해 주세요.</p>
        )}
        <ul className="recipes">
          {result?.recipes.map((recipe, index) => {
            const have = recipe.ingredients_have.length
            return (
              <li key={`${index}-${recipe.title}`}>
                <button type="button" className="card recipe" onClick={() => setSelected(recipe)}>
                  <strong>{recipe.title}</strong>
                  <span>{recipe.summary}</span>
                  <small>
                    {recipe.cook_time_min ? `${recipe.cook_time_min}분 · ` : ''}
                    {recipe.difficulty} · {recipe.servings}인분
                  </small>
                  <span className="badge">보유 재료 {have}/{have + recipe.ingredients_need.length}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <RecipeDetail
        recipe={hidden ? null : selected}
        onClose={() => setSelected(null)}
        onSave={(recipe) => onSave(recipe, result ? JSON.parse(result.key)[0] : ingredients)}
      />
    </main>
  )
}
