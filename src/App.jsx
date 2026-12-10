import { useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import AuthDialog from './components/AuthDialog.jsx'
import IngredientList from './components/IngredientList.jsx'
import ProfileView from './components/ProfileView.jsx'
import RecipeStep from './components/RecipeStep.jsx'
import SavedView from './components/SavedView.jsx'
import Uploader from './components/Uploader.jsx'
import { checkFile, toResizedDataUrl } from './image.js'
import { createItem } from './ingredients.js'

const STORAGE_KEY = 'fridge:ingredients'

function loadSaved() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY))
    if (Array.isArray(saved?.items)) return saved
  } catch {
    // 저장값이 깨졌으면 새로 시작
  }
  return { items: [], edited: false }
}

export default function App() {
  // edited: 사용자가 손댄 목록인지 (덮어쓰기 전에 확인)
  const [list, setList] = useState(loadSaved)
  const [preview, setPreview] = useState(null)
  const [status, setStatus] = useState('idle') // idle | loading | success | empty | error
  const [message, setMessage] = useState(null)
  const [pending, setPending] = useState(null) // 덮어쓰기 확인 후 실행할 작업
  const [view, setView] = useState('ingredients') // ingredients | recipes | saved | profile
  const [account, setAccount] = useState(undefined) // undefined: 확인 중, null: 비로그인
  const [auth, setAuth] = useState(null) // 로그인 창: null | { notice }
  const [signedOutByUser, setSignedOutByUser] = useState(false) // 이때만 프로필 조건을 되돌린다
  const pendingSave = useRef(null) // 로그인 후 저장할 레시피
  const [toast, setToast] = useState(null)
  const dialog = useRef(null)
  const busy = useRef(false)
  const loading = status === 'loading'
  const { items } = list

  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  }, [list])

  useEffect(() => {
    if (pending) dialog.current.showModal()
    else dialog.current.close()
  }, [pending])

  // 사진 위가 아닌 곳에 파일을 떨어뜨려도 브라우저가 파일을 열지 않게 한다.
  useEffect(() => {
    const block = (event) => event.preventDefault()
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => {
      window.removeEventListener('dragover', block)
      window.removeEventListener('drop', block)
    }
  }, [])

  async function refreshAccount() {
    try {
      const data = await api('/me')
      setAccount(data.user ? data : null)
      if (data.user) setSignedOutByUser(false)
      return data.user
    } catch {
      setAccount(null)
      setToast('로그인 상태를 확인하지 못했어요. 프로필의 알레르기 설정이 빠졌을 수 있으니 추천 조건을 확인해 주세요.')
      return null
    }
  }

  useEffect(() => {
    // 확인 메일 링크로 돌아온 경우: 주소의 토큰을 지우고 로그인 안내
    const hash = new URLSearchParams(window.location.hash.slice(1))
    if (hash.has('access_token') || hash.has('error_description')) {
      window.history.replaceState(null, '', window.location.pathname)
      setAuth({
        notice: hash.has('access_token')
          ? '이메일 확인이 끝났어요. 로그인해 주세요.'
          : '확인 링크가 만료됐거나 올바르지 않아요.',
      })
    }
    refreshAccount()
  }, [])

  const postRecipe = (recipe, sourceIngredients) =>
    api('/recipes/saved', { method: 'POST', body: { recipe, sourceIngredients } })

  // 상세 창의 저장 버튼. 보여 줄 문구를 돌려준다.
  async function saveRecipe(recipe, sourceIngredients) {
    const askLogin = (notice) => {
      pendingSave.current = [recipe, sourceIngredients]
      setAuth({ notice })
      return null
    }
    if (!account) return askLogin('레시피를 저장하려면 로그인해 주세요.')
    try {
      await postRecipe(recipe, sourceIngredients)
      return '저장했어요.'
    } catch (failure) {
      if (failure.status === 401) {
        setAccount(null)
        return askLogin('로그인이 만료됐어요. 다시 로그인하면 저장됩니다.')
      }
      return failure.message
    }
  }

  async function afterLogin() {
    await refreshAccount()
    setAuth(null)
    const pending = pendingSave.current
    pendingSave.current = null
    if (!pending) return
    try {
      await postRecipe(...pending)
      setToast(`"${pending[0].title}" 레시피를 저장했어요.`)
    } catch (failure) {
      setToast(failure.message)
    }
  }

  // byUser: 로그아웃·계정 삭제. 세션 만료는 알레르기 조건을 그대로 둔다.
  function signedOut(message, byUser = false) {
    setSignedOutByUser(byUser)
    setAccount(null)
    setView('ingredients')
    setToast(message)
  }

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST', body: {} })
      signedOut('로그아웃했어요.', true)
    } catch (failure) {
      setToast(failure.message)
    }
  }

  const go = (next) => {
    setView(next)
    setToast(null)
    window.scrollTo(0, 0)
  }

  async function recognize(image) {
    if (busy.current) return
    busy.current = true
    setStatus('loading')
    setMessage(null)
    try {
      const response = await fetch('/api/ingredients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image }),
        signal: AbortSignal.timeout(130_000), // 서버의 자동 재시도 1회까지 기다림
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !Array.isArray(data.ingredients)) {
        throw new Error(data.error || '재료 인식에 실패했어요.')
      }
      if (data.ingredients.length === 0) {
        setStatus('empty') // 기존 목록은 유지
        return
      }
      setList({ items: data.ingredients.map(createItem), edited: false })
      setStatus('success')
    } catch (error) {
      setStatus('error')
      setMessage(
        error.name === 'TimeoutError' ? '응답 시간이 초과됐어요.'
          : error instanceof TypeError ? '서버에 연결하지 못했어요.'
            : error.message,
      )
    } finally {
      busy.current = false
    }
  }

  // 수정한 목록이 있으면 확인을 받고 실행
  function guard(action) {
    if (list.edited && items.length > 0) setPending(() => action)
    else action()
  }

  async function handleFile(file) {
    const problem = checkFile(file)
    if (problem) {
      setStatus('error')
      setMessage(problem)
      return
    }
    let image
    try {
      image = await toResizedDataUrl(file)
    } catch {
      setStatus('error')
      setMessage('이미지를 읽지 못했어요. 다른 사진을 올려 주세요.')
      return
    }
    guard(() => {
      setPreview(image)
      recognize(image)
    })
  }

  const change = (update) => setList((current) => ({ items: update(current.items), edited: true }))

  return (
    <>
      <header>
        <h1>
          <button type="button" className="home" onClick={() => go('ingredients')}>🥬 냉장고 레시피</button>
        </h1>
        <nav aria-label="계정">
          {account ? (
            <>
              <button type="button" aria-pressed={view === 'saved'} onClick={() => go('saved')}>저장한 레시피</button>
              <button type="button" aria-pressed={view === 'profile'} onClick={() => go('profile')}>
                {account.profile.nickname || '내 프로필'}
              </button>
              <button type="button" onClick={logout}>로그아웃</button>
            </>
          ) : (
            account === null && <button type="button" onClick={() => setAuth({})}>로그인</button>
          )}
        </nav>
      </header>

      {toast && <p className="toast" role="status">{toast}</p>}

      <main hidden={view !== 'ingredients'}>
        <Uploader preview={preview} loading={loading} onFile={handleFile} />

        <section className="card" aria-labelledby="list-title">
          <h2 id="list-title">
            재료 목록 <span className="count">{items.length}</span>
          </h2>

          <div aria-live="polite">
            {loading && (
              <p className="notice loading">
                <span className="spinner" aria-hidden="true" /> 재료 인식 중… 최대 1~2분 걸릴 수 있어요.
              </p>
            )}
            {status === 'success' && <p className="notice">인식 결과를 확인하고 틀린 재료는 눌러서 고쳐 주세요.</p>}
            {status === 'empty' && <p className="notice">재료를 찾지 못했어요. 직접 추가해 보세요.</p>}
            {status === 'error' && (
              <p className="notice failed">
                {message} 아래에서 직접 입력해 계속할 수도 있어요.
                {preview && (
                  <button type="button" onClick={() => guard(() => recognize(preview))}>다시 시도</button>
                )}
              </p>
            )}
            {status === 'idle' && items.length === 0 && (
              <p className="notice">사진을 올리면 재료를 찾아 드려요. 직접 입력해도 됩니다.</p>
            )}
          </div>

          <IngredientList
            items={items}
            disabled={loading}
            onAdd={(name) => change((current) => [...current, createItem({ name, source: 'manual' })])}
            onRename={(id, name) =>
              change((current) => current.map((item) => (item.id === id ? { ...item, name, source: 'manual' } : item)))
            }
            onRemove={(id) => change((current) => current.filter((item) => item.id !== id))}
          />

          <div className="actions">
            <button type="button" disabled={!preview || loading} onClick={() => guard(() => recognize(preview))}>
              재료 다시 인식
            </button>
            <button type="button" className="primary" disabled={items.length === 0 || loading} onClick={() => {
                setView('recipes')
                window.scrollTo(0, 0)
              }}>
              레시피 추천받기
            </button>
          </div>
        </section>
      </main>

      {/* 숨겨도 마운트를 유지해 생성 중인 요청과 결과가 사라지지 않게 한다 */}
      <RecipeStep
        hidden={view !== 'recipes'}
        ingredients={items.map((item) => item.name)}
        profile={account?.profile ?? (signedOutByUser ? null : undefined)}
        onBack={() => setView('ingredients')}
        onSave={saveRecipe}
      />

      {account && view === 'saved' && <SavedView onSessionExpired={() => signedOut('로그인이 만료됐어요.')} />}
      {account && view === 'profile' && (
        <ProfileView
          user={account.user}
          profile={account.profile}
          onSaved={(profile) => setAccount((current) => ({ ...current, profile }))}
          onDeleted={() => signedOut('계정을 삭제했어요.', true)}
        />
      )}

      <AuthDialog
        open={Boolean(auth)}
        notice={auth?.notice}
        onClose={() => {
          setAuth(null)
          pendingSave.current = null
        }}
        onLogin={afterLogin}
      />

      <dialog ref={dialog} onClose={() => setPending(null)}>
        <p>직접 수정한 재료 목록이 새 인식 결과로 바뀝니다. 계속할까요?</p>
        <div className="actions">
          <button type="button" onClick={() => setPending(null)}>취소</button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              pending()
              setPending(null)
            }}
          >
            계속
          </button>
        </div>
      </dialog>
    </>
  )
}
