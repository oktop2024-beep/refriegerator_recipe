// Vercel 서버리스 함수 진입점. 로컬 실행은 server/index.js 를 사용한다.
import { createApp } from '../server/app.js'
import { createSupabase } from '../server/supabase.js'

const app = createApp({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseUrl: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
  supabase: createSupabase(process.env),
})
// Vercel 프록시 뒤: Secure 쿠키와 사용자별 호출 제한에 필요
app.set('trust proxy', 1)

export default app
