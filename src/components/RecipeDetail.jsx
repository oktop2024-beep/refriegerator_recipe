import { useEffect, useRef, useState } from 'react'
import { ALLERGY_NOTICE } from '../allergy.js'

const line = (item) => `${item.name}${item.amount ? ` ${item.amount}` : ''}`

function toText(recipe) {
  return [
    recipe.title,
    recipe.summary,
    `${recipe.cook_time_min ? `${recipe.cook_time_min}분 · ` : ''}${recipe.difficulty} · ${recipe.servings}인분`,
    '',
    `[보유 재료] ${recipe.ingredients_have.map(line).join(', ') || '없음'}`,
    `[추가로 필요] ${recipe.ingredients_need.map(line).join(', ') || '없음'}`,
    '',
    ...recipe.steps.map((step, index) => `${index + 1}. ${step.replace(/^\d+[.)]\s*/, '')}`),
    ...(recipe.tips ? ['', `팁: ${recipe.tips}`] : []),
    '',
    `※ ${ALLERGY_NOTICE}`,
  ].join('\n')
}

export default function RecipeDetail({ recipe, onClose, onSave, children }) {
  const dialog = useRef(null)
  const [copyState, setCopyState] = useState(null)
  const [saveState, setSaveState] = useState(null)

  useEffect(() => {
    setCopyState(null)
    setSaveState(null)
    if (!recipe) dialog.current.close()
    else if (!dialog.current.open) dialog.current.showModal()
  }, [recipe])

  async function save() {
    setSaveState({ busy: true })
    // onSave 는 화면에 보여 줄 문구를 돌려준다.
    setSaveState({ text: await onSave(recipe) })
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(toText(recipe))
      setCopyState('복사했어요.')
    } catch {
      setCopyState('복사하지 못했어요. 직접 선택해서 복사해 주세요.')
    }
  }

  return (
    <dialog ref={dialog} className="detail" onClose={onClose}>
      {recipe && (
        <>
          <h2>{recipe.title}</h2>
          <p className="notice">{recipe.summary}</p>
          <p className="allergy" role="note">⚠️ {ALLERGY_NOTICE}</p>
          <h3>보유 재료</h3>
          <ul>
            {recipe.ingredients_have.map((item, index) => (
              <li key={index}>
                {line(item)}
                {item.basic && <span className="tag">기본 양념</span>}
              </li>
            ))}
          </ul>
          <h3 className="need">추가로 필요한 재료</h3>
          {recipe.ingredients_need.length ? (
            <ul>
              {recipe.ingredients_need.map((item, index) => (
                <li key={index}>{line(item)}</li>
              ))}
            </ul>
          ) : (
            <p className="notice">없어요. 바로 만들 수 있어요.</p>
          )}
          <h3>조리 순서</h3>
          <ol>
            {recipe.steps.map((step, index) => (
              <li key={index}>{step.replace(/^\d+[.)]\s*/, '')}</li>
            ))}
          </ol>
          {recipe.tips && <p className="notice">💡 {recipe.tips}</p>}
          {children}
          <div className="actions">
            {saveState?.text && <span className="notice" role="status">{saveState.text}</span>}
            {copyState && <span className="notice" role="status">{copyState}</span>}
            <button type="button" onClick={copy}>레시피 복사</button>
            {onSave && (
              <button type="button" disabled={saveState?.busy} onClick={save}>저장</button>
            )}
            <button type="button" className="primary" onClick={onClose}>닫기</button>
          </div>
        </>
      )}
    </dialog>
  )
}
