import { useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ChevronDown,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  LogOut,
  RefreshCw,
} from 'lucide-react'
import type { AppSettings } from '../db/database'
import {
  connectGDrive,
  disconnectGDrive,
  getGDriveSession,
  listDriveBackups,
  restoreBackupFromDrive,
  uploadBackupToDrive,
  type GDriveBackupFile,
} from '../lib/gdrive'
import { formatBytes } from '../lib/media'
import { formatRelativeTime } from '../lib/dates'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { TactileToggle } from './TactileToggle'
import { SpringSheet } from './SpringSheet'

interface GoogleDriveSectionProps {
  settings: AppSettings
  onUpdateSettings: (changes: Partial<AppSettings>) => void
  onToast: (msg: string) => void
}

export function GoogleDriveSection({
  settings,
  onUpdateSettings,
  onToast,
}: GoogleDriveSectionProps) {
  const isNative = Capacitor.isNativePlatform()
  const [advancedOpen, setAdvancedOpen] = useState(!isNative)
  const [clientIdDraft, setClientIdDraft] = useState(settings.gdriveClientId || '')
  const [guideOpen, setGuideOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [sessionVersion, setSessionVersion] = useState(0)
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [driveFiles, setDriveFiles] = useState<GDriveBackupFile[]>([])
  const [selectedFile, setSelectedFile] = useState<GDriveBackupFile | null>(null)

  // Force recomputation when session updates
  void sessionVersion
  const session = getGDriveSession()
  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  const handleConnect = async (prompt = 'consent') => {
    const id = clientIdDraft.trim() || settings.gdriveClientId || ''
    if (!id) {
      onToast('Paste your Google OAuth Client ID first')
      return
    }
    setBusy(true)
    try {
      onUpdateSettings({ gdriveClientId: id })
      const user = await connectGDrive(id, prompt)
      setSessionVersion((v) => v + 1)
      onToast(`Connected as ${user.name}`)
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Google sign-in failed')
    } finally {
      setBusy(false)
    }
  }

  const handleBackupNow = async () => {
    setBusy(true)
    setProgress(5)
    try {
      const res = await uploadBackupToDrive({
        keepLatest5: settings.gdriveKeepLatest5 !== false,
        onProgress: setProgress,
      })
      onToast(`Backed up (${formatBytes(res.size)})`)
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Drive backup failed')
    } finally {
      setBusy(false)
      setTimeout(() => setProgress(null), 500)
    }
  }

  const handleOpenRestore = async () => {
    setBusy(true)
    try {
      const list = await listDriveBackups()
      setDriveFiles(list)
      setRestoreOpen(true)
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not list Drive backups')
    } finally {
      setBusy(false)
    }
  }

  const handleDoRestore = async (replaceAll: boolean) => {
    if (!selectedFile) return
    setBusy(true)
    try {
      const summary = await restoreBackupFromDrive(
        selectedFile.id,
        selectedFile.name,
        replaceAll
      )
      setSelectedFile(null)
      setRestoreOpen(false)
      onToast(
        replaceAll
          ? `Restored ${summary.notesAdded} notes & ${summary.vaultAdded} Vault items`
          : `Merged ${summary.notesAdded} new notes & ${summary.vaultAdded} Vault items`
      )
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Restore failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setAdvancedOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-1 py-0.5 text-left cursor-pointer"
      >
        <h2 className="text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
          {isNative ? 'Advanced Web/PWA Direct Sync' : 'Google Drive Direct Sync'}
        </h2>
        <div className="flex shrink-0 items-center gap-1.5">
          {settings.gdriveLastBackupAt && (
            <span className="text-[11px] font-medium" style={{ color: 'var(--ink-tertiary)' }}>
              Last: {formatRelativeTime(settings.gdriveLastBackupAt)}
            </span>
          )}
          <ChevronDown
            className="h-4 w-4 transition-transform duration-200"
            style={{
              color: 'var(--ink-tertiary)',
              transform: advancedOpen ? 'rotate(180deg)' : 'rotate(0deg)',
            }}
          />
        </div>
      </button>

      {advancedOpen && (
      <div className="tarz-card flex flex-col gap-3 p-4">
        {/* Status & Actions */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
              style={{
                backgroundColor: session.token ? 'var(--success-soft)' : 'var(--bg-recessed)',
                color: session.token ? 'var(--success)' : 'var(--ink-secondary)',
              }}
            >
              <Cloud className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold truncate" style={{ color: 'var(--ink-primary)' }}>
                {session.token
                  ? session.user?.name || 'Connected'
                  : session.expired
                  ? 'Session Expired'
                  : 'Not Connected'}
              </div>
              <div className="text-[11px] truncate" style={{ color: 'var(--ink-secondary)' }}>
                {session.token
                  ? session.user?.email || 'drive.file scope'
                  : 'Personal Tarz Backups folder'}
              </div>
            </div>
          </div>

          {session.token ? (
            <button
              type="button"
              onClick={() => {
                disconnectGDrive()
                setSessionVersion((v) => v + 1)
                onToast('Disconnected Google Drive')
              }}
              className="inline-flex h-[36px] shrink-0 items-center gap-1 rounded-[14px] px-3 text-[11.5px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConnect(session.expired ? '' : 'consent')}
              className="tarz-lime-pill inline-flex h-[36px] shrink-0 items-center gap-1 rounded-[14px] px-3.5 text-[12px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {session.expired ? <RefreshCw className="h-3.5 w-3.5 shrink-0" /> : null}
              {session.expired ? 'Reconnect' : 'Connect'}
            </button>
          )}
        </div>

        {/* Client ID input */}
        <div className="flex flex-col gap-1.5">
          <div className="flex w-full items-center gap-2">
            <input
              type="text"
              value={clientIdDraft}
              onChange={(e) => setClientIdDraft(e.target.value)}
              placeholder="Google OAuth Client ID"
              className="h-[40px] min-w-0 flex-1 rounded-[12px] px-3 text-[12.5px] outline-none"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
            />
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({ gdriveClientId: clientIdDraft.trim() })
                onToast('Saved OAuth Client ID')
              }}
              className="h-[40px] shrink-0 rounded-[14px] px-3.5 text-[12px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
            >
              Save
            </button>
          </div>

          <button
            type="button"
            onClick={() => setGuideOpen((o) => !o)}
            className="flex items-center justify-between px-1 text-[11.5px] font-semibold cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <span>Quick Setup Guide</span>
            <ChevronDown
              className="h-3.5 w-3.5 transition-transform"
              style={{ transform: guideOpen ? 'rotate(180deg)' : 'none' }}
            />
          </button>

          <AnimatePresence initial={false}>
            {guideOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div
                  className="rounded-[14px] p-3 text-[11.5px] leading-relaxed flex flex-col gap-2"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
                >
                  <div>1. Open Google Cloud Console → Enable Google Drive API.</div>
                  <div>2. Create OAuth 2.0 Client ID (Web application).</div>
                  <div>3. Add this exact origin under Authorized JavaScript Origins:</div>
                  <div className="flex items-center gap-2">
                    <code
                      className="flex-1 truncate rounded-[8px] px-2 py-1 text-[11px]"
                      style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)' }}
                    >
                      {origin}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(origin)
                        onToast('Copied origin URL')
                      }}
                      className="inline-flex h-[28px] shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
                    >
                      <Copy className="h-3 w-3" />
                      Copy
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Backup / Restore actions */}
        {session.token && (
          <>
            {progress !== null && (
              <div
                className="h-[5px] w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-recessed)' }}
              >
                <motion.div
                  className="h-full rounded-full"
                  style={{ backgroundColor: 'var(--accent-coral)' }}
                  animate={{ width: `${progress}%` }}
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <motion.button
                type="button"
                disabled={busy}
                whileTap={{ scale: TAP_SCALE.button }}
                transition={SPRINGS.tap}
                onClick={() => void handleBackupNow()}
                className="inline-flex h-[42px] items-center justify-center gap-1.5 rounded-[14px] text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
              >
                <CloudUpload className="h-4 w-4 shrink-0" />
                Backup Now
              </motion.button>
              <motion.button
                type="button"
                disabled={busy}
                whileTap={{ scale: TAP_SCALE.button }}
                transition={SPRINGS.tap}
                onClick={() => void handleOpenRestore()}
                className="inline-flex h-[42px] items-center justify-center gap-1.5 rounded-[14px] text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
              >
                <Download className="h-4 w-4 shrink-0" />
                Restore
              </motion.button>
            </div>
          </>
        )}

        {/* Retention & Auto-Backup toggles */}
        <div
          className="divide-y divide-[var(--border-hairline)] border-t pt-1"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex w-full items-center justify-between gap-3 py-1.5">
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                Keep Latest 5 Backups
              </div>
              <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                Auto-prunes older Tarz zips
              </div>
            </div>
            <TactileToggle
              checked={settings.gdriveKeepLatest5 !== false}
              onChange={(v) => onUpdateSettings({ gdriveKeepLatest5: v })}
              label="Keep latest 5 backups"
              haptics={settings.haptics}
            />
          </div>
          <div className="flex w-full items-center justify-between gap-3 py-1.5">
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                Smart Auto-Backup
              </div>
              <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                Sync quietly when data changes
              </div>
            </div>
            <TactileToggle
              checked={Boolean(settings.gdriveAutoBackup)}
              onChange={(v) => onUpdateSettings({ gdriveAutoBackup: v })}
              label="Toggle auto-backup"
              haptics={settings.haptics}
            />
          </div>
        </div>
      </div>
      )}

      {/* Restore Picker Sheet */}
      <SpringSheet
        open={restoreOpen}
        onClose={() => {
          setRestoreOpen(false)
          setSelectedFile(null)
        }}
        ariaLabel="Restore from Google Drive"
      >
        <div className="flex flex-col gap-3 pb-2">
          <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            {selectedFile ? 'Choose Restore Mode' : 'Tarz Backups on Drive'}
          </h3>

          {selectedFile ? (
            <div className="flex flex-col gap-2.5">
              <div className="tarz-card px-4 py-3">
                <div className="text-[13.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  {selectedFile.name}
                </div>
                <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                  {formatBytes(selectedFile.size)} ·{' '}
                  {selectedFile.createdTime
                    ? new Date(selectedFile.createdTime).toLocaleString()
                    : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDoRestore(false)}
                className="h-[46px] rounded-full text-[14px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
              >
                Merge Safely (Keep Existing)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDoRestore(true)}
                className="h-[46px] rounded-full text-[14px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--danger)', color: '#FFFFFF' }}
              >
                Replace All Local Data
              </button>
              <button
                type="button"
                onClick={() => setSelectedFile(null)}
                className="h-[40px] rounded-full text-[13px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
              >
                Back to list
              </button>
            </div>
          ) : driveFiles.length === 0 ? (
            <p className="px-1 py-4 text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
              No Tarz backups found in Drive yet.
            </p>
          ) : (
            <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
              {driveFiles.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFile(f)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
                >
                  <div className="min-w-0 pr-2">
                    <div className="text-[13px] font-semibold truncate" style={{ color: 'var(--ink-primary)' }}>
                      {f.name}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      {f.createdTime ? new Date(f.createdTime).toLocaleString() : 'Backup'}
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold tabular-nums shrink-0" style={{ color: 'var(--ink-tertiary)' }}>
                    {formatBytes(f.size)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </SpringSheet>
    </section>
  )
}
