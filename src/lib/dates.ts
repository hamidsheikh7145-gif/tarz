export function toDateKey(input: Date | number | string): string {
  const d = input instanceof Date ? input : new Date(input)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function formatRelativeTime(timestamp: number): string {
  const now = Date.now()
  const diffSec = Math.floor((now - timestamp) / 1000)
  if (diffSec < 45) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay === 1) return 'Yesterday'
  if (diffDay < 7) return `${diffDay}d ago`

  const d = new Date(timestamp)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
}

export function formatShortDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const date = new Date(y, (m || 1) - 1, d || 1)
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function getWeekProgress(now = new Date()): number {
  // Monday = 1 .. Sunday = 7
  const jsDay = now.getDay()
  const dayOfWeek = jsDay === 0 ? 7 : jsDay
  const fractionOfDay = (now.getHours() * 60 + now.getMinutes()) / 1440
  return Math.min(1, Math.max(0.08, (dayOfWeek - 1 + fractionOfDay) / 7))
}

export function getReadingStats(text: string): {
  words: number
  characters: number
  readMinutes: number
} {
  const cleaned = text.trim()
  const words = cleaned ? cleaned.split(/\s+/).filter(Boolean).length : 0
  const characters = text.length
  const readMinutes = Math.max(1, Math.ceil(words / 220))
  return { words, characters, readMinutes }
}
