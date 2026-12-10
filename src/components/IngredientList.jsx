import { useState } from 'react'
import { checkName } from '../ingredients.js'

const CATEGORY_LABEL = { seasoning: '조미료', drink: '음료' }

function Chip({ item, items, disabled, onRename, onRemove }) {
  const [draft, setDraft] = useState(null) // null이면 편집 중이 아님
  const [error, setError] = useState(null)

  const cancel = () => {
    setDraft(null)
    setError(null)
  }

  const save = () => {
    const name = draft.trim()
    if (!name || name === item.name) return cancel()
    const problem = checkName(items, name, item.id)
    if (problem) return setError(problem)
    onRename(item.id, name)
    cancel()
  }

  if (draft !== null) {
    return (
      <li className="chip editing">
        <input
          autoFocus
          value={draft}
          maxLength={30}
          aria-label={`${item.name} 이름 수정`}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return // 한글 조합 중 Enter 무시
            if (event.key === 'Enter') save()
            if (event.key === 'Escape') cancel()
          }}
        />
        {error && <span className="chip-error" role="alert">{error}</span>}
      </li>
    )
  }

  const low = item.confidence === 'low' && item.source === 'ai'
  return (
    <li className={`chip${low ? ' low' : ''}${item.source === 'manual' ? ' manual' : ''}`}>
      <button type="button" className="chip-name" disabled={disabled} title="눌러서 수정" onClick={() => setDraft(item.name)}>
        {item.name}
        {CATEGORY_LABEL[item.category] && <span className="tag">{CATEGORY_LABEL[item.category]}</span>}
        {low && <span className="tag warn">확인 필요</span>}
        {item.source === 'manual' && <span className="tag mine">직접 입력</span>}
      </button>
      <button type="button" className="chip-remove" disabled={disabled} aria-label={`${item.name} 삭제`} onClick={() => onRemove(item.id)}>
        ✕
      </button>
    </li>
  )
}

export default function IngredientList({ items, disabled, onAdd, onRename, onRemove }) {
  const [name, setName] = useState('')
  const [error, setError] = useState(null)

  const submit = (event) => {
    event.preventDefault()
    const problem = checkName(items, name)
    if (problem) return setError(problem)
    onAdd(name.trim())
    setName('')
    setError(null)
  }

  return (
    <>
      <ul className="chips">
        {items.map((item) => (
          <Chip key={item.id} item={item} items={items} disabled={disabled} onRename={onRename} onRemove={onRemove} />
        ))}
      </ul>
      <form className="add" onSubmit={submit}>
        <input
          value={name}
          maxLength={30}
          disabled={disabled}
          placeholder="빠진 재료 추가 (예: 두부)"
          aria-label="추가할 재료 이름"
          onChange={(event) => {
            setName(event.target.value)
            setError(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault()
          }}
        />
        <button type="submit" disabled={disabled}>추가</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}
