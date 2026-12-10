// OpenRouter Chat Completions 공통 호출부

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export async function chat(payload, { apiKey, baseUrl, fetchImpl = fetch, timeoutMs }) {
  let response
  let body
  try {
    response = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })
    body = await response.json()
  } catch (error) {
    if (error.name === 'TimeoutError') throw new ApiError(504, 'AI 응답 시간이 초과됐어요. 다시 시도해 주세요.')
    // 응답은 왔지만 JSON이 아니면 아래에서 상태 코드로 처리한다.
    if (!response) throw new ApiError(502, 'AI 서버에 연결하지 못했어요. 다시 시도해 주세요.')
  }

  // OpenRouter는 HTTP 200 안에 error를 담아 보내기도 한다.
  const status = response.ok ? body?.error?.code : response.status
  if (status === 429) throw new ApiError(429, '무료 모델 사용 한도에 걸렸어요. 잠시 후 다시 시도해 주세요.')
  if (!response.ok || body?.error) {
    console.error('OpenRouter 오류:', status, String(body?.error?.message ?? '').slice(0, 200))
    throw new ApiError(502, 'AI 모델 호출에 실패했어요. 잠시 후 다시 시도해 주세요.')
  }
  return body?.choices?.[0]?.message?.content
}

// 응답 문자열에서 JSON 객체를 꺼낸다. 실패하면 null.
export function parseJson(content) {
  if (typeof content !== 'string') return null
  const start = content.indexOf('{')
  const end = content.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    return JSON.parse(content.slice(start, end + 1))
  } catch {
    return null
  }
}
