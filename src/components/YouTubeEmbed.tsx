import { useState } from 'react'
import { ExternalLink, Play } from 'lucide-react'
import { parseYouTubeUrl } from '../lib/youtube'

interface YouTubeEmbedProps {
  url: string
  compact?: boolean
}

/**
 * Lightweight 16:9 tap-to-play YouTube facade using youtube-nocookie.com.
 * Only mounts iframe after user tap so scrolling stays locked at 60fps on Android.
 */
export function YouTubeEmbed({ url, compact = false }: YouTubeEmbedProps) {
  const [playing, setPlaying] = useState(false)
  const info = parseYouTubeUrl(url)
  if (!info) return null

  return (
    <div
      className={`relative w-full overflow-hidden rounded-[16px] ${compact ? '' : 'my-2'}`}
      style={{
        aspectRatio: '16 / 9',
        backgroundColor: 'var(--bg-recessed)',
        border: '1px solid var(--border-hairline)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {playing ? (
        <iframe
          src={info.embedUrl}
          title="YouTube video player"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          loading="lazy"
          className="h-full w-full border-0"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label="Play YouTube video"
          className="group relative h-full w-full cursor-pointer border-0 p-0"
        >
          <img
            src={info.thumbnailUrl}
            alt="YouTube thumbnail"
            loading="lazy"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
            <span
              className="flex h-[52px] w-[52px] items-center justify-center rounded-full transition-transform group-active:scale-90"
              style={{
                background: 'radial-gradient(circle at 32% 28%, var(--accent-lime-center) 0%, var(--accent-lime-edge) 100%)',
                color: '#171B2A',
                boxShadow: '0 8px 20px -4px rgba(0,0,0,0.35)',
              }}
            >
              <Play className="h-5 w-5 ml-0.5" fill="currentColor" strokeWidth={1.5} />
            </span>
          </div>
          <a
            href={info.canonicalUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold"
            style={{ backgroundColor: 'rgba(18,21,28,0.72)', color: '#FFFFFF', textDecoration: 'none' }}
          >
            <ExternalLink className="h-3 w-3" />
            Open
          </a>
        </button>
      )}
    </div>
  )
}
