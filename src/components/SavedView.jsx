import { useEffect, useState } from 'react'
import { ALLERGY_NOTICE } from '../allergy.js'
import { api } from '../api.js'
import RecipeDetail from './RecipeDetail.jsx'

function SavedExtras({ item, onPatch, onRemove }) {
  const [memo, setMemo] = useState(item.memo ?? '')
  const [status, setStatus] = useState(null)
  const [confirming, setConfirming] = useState(false)

  const run = async (action, done) => {
    setStatus(null)
    try {
      await action()
      if (done) setStatus(done)
    } catch (failure) {
      setStatus(failure.message)
    }
  }

  return (
    <div className="stack extras">
      <label>
        메모
        <textarea value={memo} maxLength={500} rows={3} onChange={(event) => setMemo(event.target.value)} />
      </label>
      <div className="row">
        <button type="button" onClick={() => run(() => onPatch(item.id, { memo }), '메모를 저장했어요.')}>메모 저장</button>
        <button type="button" onClick={() => run(() => onPatch(item.id, { is_favorite: !item.is_favorite }))}>
          {item.is_favorite ? '★ 즐겨찾기 해제' : '☆ 즐겨찾기'}
        </button>
        {confirming ? (
          <>
            <button type="button" className="danger" onClick={() => run(() => onRemove(item.id))}>정말 삭제</button>
            <button type="button" onClick={() => setConfirming(false)}>취소</button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)}>삭제</button>
        )}
      </div>
      {status && <p className="notice" role="status">{status}</p>}
    </div>
  )
}

export default function SavedView({ onSessionExpired }) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState(null)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('recent')
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [selectedId, setSelectedId] = useState(null)

  async function load() {
    setError(null)
    try {
      setItems((await api('/recipes/saved')).recipes)
    } catch (failure) {
      if (failure.status === 401) onSessionExpired()
      setError(failure.message)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const patch = async (id, body) => {
    const { recipe } = await api(`/recipes/saved/${id}`, { method: 'PATCH', body })
    setItems((current) => current.map((item) => (item.id === id ? recipe : item)))
  }

  const remove = async (id) => {
    await api(`/recipes/saved/${id}`, { method: 'DELETE' })
    setSelectedId(null)
    setItems((current) => current.filter((item) => item.id !== id))
  }

  const term = query.trim().toLowerCase()
  const shown = (items ?? [])
    .filter((item) => !onlyFavorites || item.is_favorite)
    .filter((item) => {
      if (!term) return true
      const recipe = item.recipe_json
      const names = [...recipe.ingredients_have, ...recipe.ingredients_need].map((i) => i.name)
      return [item.title, ...names].some((text) => text.toLowerCase().includes(term))
    })
    // 서버가 최신순으로 주므로 즐겨찾기 우선일 때만 다시 정렬
    .sort((a, b) => (sort === 'favorite' ? b.is_favorite - a.is_favorite : 0))
  const selected = items?.find((item) => item.id === selectedId)

  return (
    <main className="narrow">
      <h2>저장한 레시피</h2>
      <p className="allergy" role="note">
        ⚠️ {ALLERGY_NOTICE} 저장한 레시피는 지금의 프로필 알레르기 설정으로 다시 걸러지지 않아요.
      </p>
      <div className="row filters">
        <input
          type="search"
          value={query}
          placeholder="제목·재료 검색"
          aria-label="저장한 레시피 검색"
          onChange={(event) => setQuery(event.target.value)}
        />
        <select value={sort} aria-label="정렬" onChange={(event) => setSort(event.target.value)}>
          <option value="recent">최신순</option>
          <option value="favorite">즐겨찾기 우선</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={onlyFavorites} onChange={(event) => setOnlyFavorites(event.target.checked)} />
          즐겨찾기만
        </label>
      </div>

      {error && (
        <p className="card notice failed" role="alert">
          {error} <button type="button" onClick={load}>다시 시도</button>
        </p>
      )}
      {!items && !error && <p className="notice">불러오는 중…</p>}
      {items && shown.length === 0 && (
        <p className="card notice">{items.length ? '조건에 맞는 레시피가 없어요.' : '아직 저장한 레시피가 없어요.'}</p>
      )}
      <ul className="recipes grid">
        {shown.map((item) => (
          <li key={item.id}>
            <button type="button" className="card recipe" onClick={() => setSelectedId(item.id)}>
              <strong>
                {item.is_favorite && <span aria-label="즐겨찾기">★ </span>}
                {item.title}
              </strong>
              <small>
                {item.recipe_json.cook_time_min ? `${item.recipe_json.cook_time_min}분 · ` : ''}
                {item.recipe_json.difficulty}
              </small>
              <small>저장일 {new Date(item.created_at).toLocaleDateString('ko-KR')}</small>
            </button>
          </li>
        ))}
      </ul>

      <RecipeDetail recipe={selected?.recipe_json ?? null} onClose={() => setSelectedId(null)}>
        {selected && <SavedExtras key={selected.id} item={selected} onPatch={patch} onRemove={remove} />}
      </RecipeDetail>
    </main>
  )
}
