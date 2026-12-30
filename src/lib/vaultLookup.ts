import { nativeFetchJSON } from './nativeHttp'

export interface VaultLookupResult {
  id: string
  kind: 'movie' | 'show' | 'anime' | 'manga'
  title: string
  year: number | null
  creator: string // Cast/Actors for movie/show, Studio/Author for anime/manga
  coverUrl: string | null
  progressTotal: number | null
  progressUnit: 'Ch' | 'Ep' | 'Min' | 'Page'
  rating: number | null
  genres: string[]
  summary: string
  sourceUrl: string | null
  suggestedShelf: 'Movies' | 'Shows' | 'Anime' | 'Manga'
}

interface ImdbSuggestionItem {
  id?: string
  l?: string
  q?: string
  qid?: string
  s?: string
  y?: number
  i?: { imageUrl?: string }
}

interface TvMazeSearchItem {
  show?: {
    id?: number
    name?: string
    premiered?: string
    rating?: { average?: number | null }
    genres?: string[]
    summary?: string
    url?: string
    network?: { name?: string }
    webChannel?: { name?: string }
    image?: { original?: string; medium?: string }
  }
}

interface ItunesResult {
  trackId?: number
  trackName?: string
  artistName?: string
  releaseDate?: string
  artworkUrl100?: string
  primaryGenreName?: string
  longDescription?: string
  shortDescription?: string
  trackViewUrl?: string
  trackTimeMillis?: number
}

interface JikanItem {
  mal_id?: number
  title?: string
  title_english?: string | null
  year?: number | null
  published?: { prop?: { from?: { year?: number | null } } }
  aired?: { prop?: { from?: { year?: number | null } } }
  episodes?: number | null
  chapters?: number | null
  score?: number | null
  synopsis?: string | null
  url?: string | null
  images?: { jpg?: { large_image_url?: string; image_url?: string } }
  genres?: { name?: string }[]
  studios?: { name?: string }[]
  authors?: { name?: string }[]
}

function stripHtml(raw?: string | null): string {
  if (!raw) return ''
  return raw.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
}

export async function lookupMoviesAndShows(query: string): Promise<VaultLookupResult[]> {
  const q = query.trim()
  if (!q) return []

  // 1) Primary: IMDb Suggestion JSON (zero API key, returns title, poster, actors, year)
  try {
    const first = q[0].toLowerCase().replace(/[^a-z0-9]/, 'x') || 'x'
    const url = `https://v3.sg.media-imdb.com/suggestion/${encodeURIComponent(first)}/${encodeURIComponent(q)}.json`
    const data = await nativeFetchJSON<{ d?: ImdbSuggestionItem[] }>(url)
    const items = (data?.d || []).filter(
      (x) =>
        x.l &&
        (x.qid === 'movie' ||
          x.qid === 'tvSeries' ||
          x.qid === 'tvMiniSeries' ||
          x.qid === 'tvMovie' ||
          x.qid === 'feature' ||
          !x.qid)
    )
    if (items.length > 0) {
      return items.slice(0, 5).map((x, idx) => {
        const isShow = x.qid === 'tvSeries' || x.qid === 'tvMiniSeries' || (x.q || '').toLowerCase().includes('tv')
        const rawPoster = x.i?.imageUrl || null
        // Scale down huge IMDb originals slightly for fast mobile thumbnails
        const thumb = rawPoster ? rawPoster.replace(/\._V1_.*?\./, '._V1_UX480_.') : null
        return {
          id: x.id || `imdb_${idx}`,
          kind: isShow ? 'show' : 'movie',
          title: x.l || q,
          year: typeof x.y === 'number' ? x.y : null,
          creator: x.s || '',
          coverUrl: thumb,
          progressTotal: null,
          progressUnit: isShow ? 'Ep' : 'Min',
          rating: null,
          genres: [],
          summary: '',
          sourceUrl: x.id ? `https://www.imdb.com/title/${x.id}/` : null,
          suggestedShelf: isShow ? 'Shows' : 'Movies',
        }
      })
    }
  } catch {
    // Fall through to iTunes / TVMaze
  }

  // 2) Fallback: iTunes Movie Search + TVMaze Show Search in parallel
  const results: VaultLookupResult[] = []
  try {
    const itunes = await nativeFetchJSON<{ results?: ItunesResult[] }>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=movie&limit=4`
    )
    for (const m of itunes?.results || []) {
      if (!m.trackName) continue
      const y = m.releaseDate ? parseInt(m.releaseDate.slice(0, 4), 10) : null
      const mins = m.trackTimeMillis ? Math.round(m.trackTimeMillis / 60000) : null
      results.push({
        id: `itunes_${m.trackId || m.trackName}`,
        kind: 'movie',
        title: m.trackName,
        year: Number.isFinite(y) ? y : null,
        creator: m.artistName || '',
        coverUrl: m.artworkUrl100 ? m.artworkUrl100.replace('100x100bb', '600x900bb') : null,
        progressTotal: mins,
        progressUnit: 'Min',
        rating: null,
        genres: m.primaryGenreName ? [m.primaryGenreName] : [],
        summary: stripHtml(m.longDescription || m.shortDescription),
        sourceUrl: m.trackViewUrl || null,
        suggestedShelf: 'Movies',
      })
    }
  } catch {
    // Continue to TVMaze
  }

  try {
    const tvmaze = await nativeFetchJSON<TvMazeSearchItem[]>(
      `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`
    )
    for (const entry of (tvmaze || []).slice(0, 4)) {
      const s = entry.show
      if (!s?.name) continue
      const y = s.premiered ? parseInt(s.premiered.slice(0, 4), 10) : null
      results.push({
        id: `tvmaze_${s.id || s.name}`,
        kind: 'show',
        title: s.name,
        year: Number.isFinite(y) ? y : null,
        creator: s.network?.name || s.webChannel?.name || '',
        coverUrl: s.image?.original || s.image?.medium || null,
        progressTotal: null,
        progressUnit: 'Ep',
        rating: typeof s.rating?.average === 'number' ? s.rating.average : null,
        genres: Array.isArray(s.genres) ? s.genres.slice(0, 4) : [],
        summary: stripHtml(s.summary),
        sourceUrl: s.url || null,
        suggestedShelf: 'Shows',
      })
    }
  } catch {
    // No fallback left
  }

  return results.slice(0, 5)
}

export async function lookupAnimeAndManga(
  query: string,
  kind: 'anime' | 'manga'
): Promise<VaultLookupResult[]> {
  const q = query.trim()
  if (!q) return []

  // 1) Primary: Jikan v4 REST API (reliable, zero API key)
  try {
    const url = `https://api.jikan.moe/v4/${kind}?q=${encodeURIComponent(q)}&limit=6&sfw=true`
    const json = await nativeFetchJSON<{ data?: JikanItem[] }>(url)
    const items = json?.data || []
    if (items.length > 0) {
      return items.slice(0, 5).map((item) => {
        const year =
          item.year ??
          (kind === 'anime' ? item.aired?.prop?.from?.year : item.published?.prop?.from?.year) ??
          null
        const creator =
          kind === 'anime'
            ? (item.studios || []).map((s) => s.name).filter(Boolean).join(', ')
            : (item.authors || []).map((a) => a.name).filter(Boolean).join(', ')
        return {
          id: `jikan_${kind}_${item.mal_id || item.title}`,
          kind,
          title: item.title_english || item.title || q,
          year: typeof year === 'number' ? year : null,
          creator,
          coverUrl: item.images?.jpg?.large_image_url || item.images?.jpg?.image_url || null,
          progressTotal: kind === 'anime' ? item.episodes ?? null : item.chapters ?? null,
          progressUnit: kind === 'anime' ? 'Ep' : 'Ch',
          rating: typeof item.score === 'number' ? Number(item.score.toFixed(1)) : null,
          genres: (item.genres || []).map((g) => g.name || '').filter(Boolean).slice(0, 4),
          summary: stripHtml(item.synopsis),
          sourceUrl: item.url || null,
          suggestedShelf: kind === 'anime' ? 'Anime' : 'Manga',
        }
      })
    }
  } catch {
    // Fall through to AniList GraphQL
  }

  // 2) Fallback: AniList GraphQL
  try {
    const gql = `
      query ($search: String, $type: MediaType) {
        Page(page: 1, perPage: 5) {
          media(search: $search, type: $type) {
            id
            title { english romaji }
            description(asHtml: false)
            chapters
            episodes
            averageScore
            seasonYear
            startDate { year }
            genres
            coverImage { large }
            siteUrl
            studios(isMain: true) { nodes { name } }
            staff(perPage: 1) { nodes { name { full } } }
          }
        }
      }
    `
    const res = await nativeFetchJSON<{
      data?: {
        Page?: {
          media?: Array<{
            id: number
            title?: { english?: string; romaji?: string }
            description?: string
            chapters?: number | null
            episodes?: number | null
            averageScore?: number | null
            seasonYear?: number | null
            startDate?: { year?: number | null }
            genres?: string[]
            coverImage?: { large?: string }
            siteUrl?: string
            studios?: { nodes?: { name?: string }[] }
            staff?: { nodes?: { name?: { full?: string } }[] }
          }>
        }
      }
    }>('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query: gql,
        variables: { search: q, type: kind === 'anime' ? 'ANIME' : 'MANGA' },
      }),
    })

    const list = res?.data?.Page?.media || []
    return list.slice(0, 5).map((m) => ({
      id: `anilist_${m.id}`,
      kind,
      title: m.title?.english || m.title?.romaji || q,
      year: m.seasonYear || m.startDate?.year || null,
      creator:
        kind === 'anime'
          ? m.studios?.nodes?.[0]?.name || ''
          : m.staff?.nodes?.[0]?.name?.full || '',
      coverUrl: m.coverImage?.large || null,
      progressTotal: kind === 'anime' ? m.episodes ?? null : m.chapters ?? null,
      progressUnit: kind === 'anime' ? 'Ep' : 'Ch',
      rating: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
      genres: (m.genres || []).slice(0, 4),
      summary: stripHtml(m.description),
      sourceUrl: m.siteUrl || null,
      suggestedShelf: kind === 'anime' ? 'Anime' : 'Manga',
    }))
  } catch {
    return []
  }
}

export async function smartVaultLookup(
  query: string,
  preferred: 'auto' | 'movie' | 'show' | 'anime' | 'manga' = 'auto'
): Promise<VaultLookupResult[]> {
  if (preferred === 'anime') return lookupAnimeAndManga(query, 'anime')
  if (preferred === 'manga') return lookupAnimeAndManga(query, 'manga')
  if (preferred === 'movie' || preferred === 'show') return lookupMoviesAndShows(query)

  const [ms, an] = await Promise.all([
    lookupMoviesAndShows(query).catch(() => []),
    lookupAnimeAndManga(query, 'anime').catch(() => []),
  ])
  return [...ms.slice(0, 3), ...an.slice(0, 2)].slice(0, 5)
}
