import { Capacitor, CapacitorHttp } from '@capacitor/core'

export interface NativeHttpOptions {
  method?: string
  headers?: Record<string, string>
  body?: string
  responseType?: 'text' | 'json' | 'blob'
}

export interface NativeHttpResponse {
  ok: boolean
  status: number
  url: string
  text: () => Promise<string>
  json: () => Promise<unknown>
}

/**
 * Uses CapacitorHttp on native Android WebView to bypass CORS cleanly
 * without globally patching window.fetch (preserving blobs, local URLs, and OAuth).
 * Falls back to standard fetch on web.
 */
export async function nativeRequest(
  url: string,
  opts?: NativeHttpOptions
): Promise<NativeHttpResponse> {
  const method = (opts?.method || 'GET').toUpperCase()
  const headers: Record<string, string> = { ...(opts?.headers || {}) }

  if (Capacitor.isNativePlatform()) {
    let data: unknown = undefined
    if (opts?.body !== undefined) {
      try {
        data =
          headers['Content-Type']?.includes('application/json') ||
          headers['content-type']?.includes('application/json')
            ? JSON.parse(opts.body)
            : opts.body
      } catch {
        data = opts.body
      }
    }

    const res = await CapacitorHttp.request({
      url,
      method,
      headers,
      data,
      responseType: opts?.responseType === 'json' ? 'json' : 'text',
    })

    const status = res.status
    const ok = status >= 200 && status < 300
    const rawData = res.data

    return {
      ok,
      status,
      url: res.url || url,
      text: async () =>
        typeof rawData === 'string' ? rawData : JSON.stringify(rawData ?? ''),
      json: async () => {
        if (typeof rawData === 'string') {
          return JSON.parse(rawData)
        }
        return rawData
      },
    }
  }

  const res = await fetch(url, {
    method,
    headers,
    body: opts?.body,
  })
  return {
    ok: res.ok,
    status: res.status,
    url: res.url || url,
    text: () => res.text(),
    json: () => res.json(),
  }
}

export async function nativeFetchJSON<T = unknown>(
  url: string,
  opts?: NativeHttpOptions
): Promise<T> {
  const res = await nativeRequest(url, { ...opts, responseType: 'json' })
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`)
  }
  return (await res.json()) as T
}

export async function nativeFetchText(
  url: string,
  opts?: NativeHttpOptions
): Promise<{ text: string; status: number }> {
  const res = await nativeRequest(url, { ...opts, responseType: 'text' })
  return { text: await res.text(), status: res.status }
}
