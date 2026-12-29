import { buildBackupZipBlob, importBackupFile, type ImportSummary } from './backup'
import { computeLocalDataHash, updateSettings } from '../db/database'

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client'
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const BACKUP_FOLDER_NAME = 'Tarz Backups'

export interface GDriveUser {
  name: string
  email: string
}

export interface GDriveBackupFile {
  id: string
  name: string
  size: number
  createdTime: string
}

interface TokenClient {
  requestAccessToken: (opts?: { prompt?: string }) => void
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string
            scope: string
            callback: (resp: {
              access_token?: string
              expires_in?: number
              error?: string
            }) => void
          }) => TokenClient
          revoke?: (token: string, done?: () => void) => void
        }
      }
    }
  }
}

let cachedToken: string | null = null
let cachedExpiryMs = 0
let cachedUser: GDriveUser | null = null
let gisLoadPromise: Promise<void> | null = null

export function getGDriveSession(): {
  token: string | null
  expired: boolean
  user: GDriveUser | null
} {
  const valid = Boolean(cachedToken && Date.now() < cachedExpiryMs - 30_000)
  return {
    token: valid ? cachedToken : null,
    expired: Boolean(cachedToken && !valid),
    user: cachedUser,
  }
}

function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'))
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  if (gisLoadPromise) return gisLoadPromise
  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`)
    if (existing) {
      existing.addEventListener('load', () => resolve())
      existing.addEventListener('error', () => reject(new Error('Could not load Google Sign-In')))
      return
    }
    const script = document.createElement('script')
    script.src = GIS_SCRIPT_URL
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => {
      gisLoadPromise = null
      reject(new Error('Could not load Google Identity Services (check connection)'))
    }
    document.head.appendChild(script)
  })
  return gisLoadPromise
}

export async function connectGDrive(clientId: string, prompt = 'consent'): Promise<GDriveUser> {
  const trimmed = clientId.trim()
  if (!trimmed) {
    throw new Error('Enter your Google OAuth Client ID first.')
  }
  await loadGisScript()
  const oauth2 = window.google?.accounts?.oauth2
  if (!oauth2) throw new Error('Google OAuth2 client unavailable.')

  const token = await new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: trimmed,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Google sign-in cancelled'))
          return
        }
        cachedToken = resp.access_token
        cachedExpiryMs = Date.now() + (resp.expires_in ?? 3500) * 1000
        resolve(resp.access_token)
      },
    })
    client.requestAccessToken({ prompt })
  })

  // Fetch user profile via Drive about endpoint (requires no extra scope beyond drive.file)
  const aboutRes = await fetch(
    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
    { headers: { Authorization: `Bearer ${token}` } }
  )
  if (!aboutRes.ok) {
    throw new Error(`Drive profile check failed (${aboutRes.status})`)
  }
  const about = (await aboutRes.json()) as {
    user?: { displayName?: string; emailAddress?: string }
  }
  cachedUser = {
    name: about.user?.displayName || 'Google Account',
    email: about.user?.emailAddress || '',
  }
  return cachedUser
}

export function disconnectGDrive(): void {
  const tok = cachedToken
  cachedToken = null
  cachedExpiryMs = 0
  cachedUser = null
  if (tok && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(tok)
    } catch {
      // Ignore
    }
  }
}

async function getOrCreateBackupFolder(token: string): Promise<string> {
  const q = encodeURIComponent(
    `name='${BACKUP_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  )
  const findRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`,
    { headers: { Authorization: `Bearer ${token}` } }
  )
  if (!findRes.ok) throw new Error(`Drive folder search failed (${findRes.status})`)
  const data = (await findRes.json()) as { files?: { id: string; name: string }[] }
  if (data.files && data.files.length > 0) {
    return data.files[0].id
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: BACKUP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  })
  if (!createRes.ok) throw new Error(`Could not create "${BACKUP_FOLDER_NAME}" folder`)
  const created = (await createRes.json()) as { id: string }
  return created.id
}

function makeBackupFilename(now = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  return `tarz-backup-${y}-${m}-${d}-${hh}${mm}.zip`
}

export async function listDriveBackups(): Promise<GDriveBackupFile[]> {
  const { token } = getGDriveSession()
  if (!token) throw new Error('Not connected to Google Drive')
  const folderId = await getOrCreateBackupFolder(token)
  const q = encodeURIComponent(
    `'${folderId}' in parents and name contains 'tarz-backup-' and trashed=false`
  )
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&fields=files(id,name,size,createdTime)&pageSize=30`,
    { headers: { Authorization: `Bearer ${token}` } }
  )
  if (!res.ok) throw new Error(`Could not list backups (${res.status})`)
  const json = (await res.json()) as {
    files?: { id: string; name: string; size?: string; createdTime?: string }[]
  }
  return (json.files || []).map((f) => ({
    id: f.id,
    name: f.name,
    size: Number(f.size || 0),
    createdTime: f.createdTime || '',
  }))
}

export async function uploadBackupToDrive(options: {
  keepLatest5?: boolean
  onProgress?: (pct: number) => void
} = {}): Promise<{ fileName: string; size: number }> {
  const { token } = getGDriveSession()
  if (!token) throw new Error('Google Drive token expired — tap Reconnect')

  options.onProgress?.(10)
  const folderId = await getOrCreateBackupFolder(token)
  options.onProgress?.(25)

  const { blob } = await buildBackupZipBlob()
  options.onProgress?.(55)

  const fileName = makeBackupFilename()
  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: 'application/zip',
  }

  const form = new FormData()
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  )
  form.append('file', blob, fileName)

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    }
  )
  if (!uploadRes.ok) {
    throw new Error(`Upload failed (${uploadRes.status})`)
  }
  options.onProgress?.(85)

  if (options.keepLatest5) {
    const existing = await listDriveBackups()
    const toDelete = existing.slice(5)
    for (const old of toDelete) {
      await fetch(`https://www.googleapis.com/drive/v3/files/${old.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {})
    }
  }

  const hash = await computeLocalDataHash()
  await updateSettings({
    gdriveLastBackupAt: Date.now(),
    gdriveLastDataHash: hash,
  })
  options.onProgress?.(100)

  return { fileName, size: blob.size }
}

export async function restoreBackupFromDrive(
  fileId: string,
  fileName: string,
  replaceAll: boolean
): Promise<ImportSummary> {
  const { token } = getGDriveSession()
  if (!token) throw new Error('Not connected to Google Drive')
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  const blob = await res.blob()
  return importBackupFile(blob, { filename: fileName, replaceAll })
}
