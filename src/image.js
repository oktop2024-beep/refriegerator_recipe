const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 10 * 1024 * 1024
const MAX_SIDE = 1280

export function checkFile(file) {
  if (!TYPES.includes(file.type)) return 'JPEG, PNG, WebP 이미지만 올릴 수 있어요.'
  if (file.size > MAX_BYTES) return '이미지는 10MB 이하여야 해요.'
  return null
}

// 긴 변 1280px 이하의 JPEG data URL로 변환 (전송량·토큰 절감)
export async function toResizedDataUrl(file) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff' // 투명 PNG가 검게 변하지 않도록
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.85)
}
