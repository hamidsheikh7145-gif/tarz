export interface ParsedYouTube {
  id: string
  startSeconds: number
  canonicalUrl: string
  thumbnailUrl: string
  embedUrl: string
}

function parseStartTime(raw: string | null): number {
  if (!raw) return 0
  if (/^\d+$/.test(raw)) return parseInt(raw, 10)
  // Support 1h2m30s / 2m10s / 90s formats
  let total = 0
  const h = raw.match(/(\d+)h/i)
  const m = raw.match(/(\d+)m/i)
  const s = raw.match(/(\d+)s/i)
  if (h) total += parseInt(h[1], 10) * 3600
  if (m) total += parseInt(m[1], 10) * 60
  if (s) total += parseInt(s[1], 10)
  return total
}

export function parseYouTubeUrl(input: string): ParsedYouTube | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }
  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase()
  let id: string | null = null

  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0]
    if (seg && /^[A-Za-z0-9_-]{11}$/.test(seg)) id = seg
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (parsed.pathname === '/watch') {
      const v = parsed.searchParams.get('v')
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) id = v
    } else if (parsed.pathname.startsWith('/shorts/')) {
      const seg = parsed.pathname.slice('/shorts/'.length).split('/')[0]
      if (seg && /^[A-Za-z0-9_-]{11}$/.test(seg)) id = seg
    } else if (parsed.pathname.startsWith('/embed/')) {
      const seg = parsed.pathname.slice('/embed/'.length).split('/')[0]
      if (seg && /^[A-Za-z0-9_-]{11}$/.test(seg)) id = seg
    }
  }

  if (!id) return null

  const startSeconds = parseStartTime(
    parsed.searchParams.get('t') || parsed.searchParams.get('start')
  )
  const startParam = startSeconds > 0 ? `&start=${startSeconds}` : ''

  return {
    id,
    startSeconds,
    canonicalUrl: startSeconds > 0 ? `https://youtu.be/${id}?t=${startSeconds}` : `https://youtu.be/${id}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${startParam}`,
  }
}

export function isYouTubeStandaloneLine(line: string): ParsedYouTube | null {
  const trimmed = line.trim()
  // Support ![yt](url)
  const mdMatch = trimmed.match(/^!\[yt\]\(([^)\s]+)\)$/i)
  if (mdMatch) return parseYouTubeUrl(mdMatch[1])
  // Support standalone URL
  if (/^https?:\/\/\S+$/i.test(trimmed)) return parseYouTubeUrl(trimmed)
  return null
}
