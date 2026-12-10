import { useRef, useState } from 'react'

export default function Uploader({ preview, loading, onFile }) {
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef(null)
  const cameraInput = useRef(null)

  const pick = (files) => {
    if (files?.[0] && !loading) onFile(files[0])
  }

  const onChange = (event) => {
    pick(event.target.files)
    event.target.value = '' // 같은 파일을 다시 고를 수 있게
  }

  return (
    <section className="card" aria-labelledby="photo-title">
      <h2 id="photo-title">냉장고 사진</h2>
      <div
        className={`dropzone${dragging ? ' dragging' : ''}${preview ? ' filled' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          pick(event.dataTransfer.files)
        }}
      >
        {preview ? (
          <img src={preview} alt="업로드한 냉장고 사진 미리보기" />
        ) : (
          <>
            <span className="icon" aria-hidden="true">🧊</span>
            <p>사진을 여기로 끌어다 놓으세요</p>
            <small>JPEG · PNG · WebP, 10MB 이하</small>
          </>
        )}
      </div>
      <div className="row">
        <button type="button" className="primary" disabled={loading} onClick={() => fileInput.current.click()}>
          {preview ? '다른 사진으로 교체' : '파일 선택'}
        </button>
        <button type="button" className="camera" disabled={loading} onClick={() => cameraInput.current.click()}>
          카메라로 촬영
        </button>
      </div>
      <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onChange} />
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={onChange} />
    </section>
  )
}
