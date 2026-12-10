import { fileURLToPath } from 'node:url'
import express from 'express'
import { createApp } from './app.js'
import { createSupabase } from './supabase.js'

const apiKey = process.env.OPENROUTER_API_KEY
const baseUrl = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1'
if (!apiKey) {
  console.error('.env에 OPENROUTER_API_KEY가 없습니다.')
  process.exit(1)
}

const supabase = createSupabase(process.env)
if (!supabase) console.warn('Supabase 환경변수가 없어 로그인·저장 기능은 꺼집니다.')
const app = createApp({ apiKey, baseUrl, supabase })
const root = fileURLToPath(new URL('..', import.meta.url))

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(`${root}/dist`))
} else {
  // 개발 모드: Vite를 같은 서버에 붙여 하나의 포트로 실행
  const { createServer } = await import('vite')
  const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'spa' })
  app.use(vite.middlewares)
}

// 로컬 전용. 외부에 공개하려면 HOST를 지정한다.
const port = Number(process.env.PORT) || 3000
const host = process.env.HOST || '127.0.0.1'
app.listen(port, host, (error) => {
  if (error) throw error
  console.log(`http://localhost:${port}`)
})
