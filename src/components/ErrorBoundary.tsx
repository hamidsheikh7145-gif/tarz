import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, Download, RotateCcw, ShieldAlert } from 'lucide-react'
import { db, updateSettings } from '../db/database'
import { triggerBlobDownload } from '../lib/backup'

interface ErrorBoundaryProps {
  children: ReactNode
  label?: string
  onReset?: () => void
}

interface ErrorBoundaryState {
  hasError: boolean
  errorMessage: string
  exporting: boolean
  exported: boolean
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    exporting: false,
    exported: false,
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[Tarz ErrorBoundary:${this.props.label ?? 'root'}]`, error, info)
  }

  handleReload = () => {
    this.setState({ hasError: false, errorMessage: '' })
    this.props.onReset?.()
  }

  handleSafeMode = async () => {
    try {
      await updateSettings({ safeMode: true })
    } catch {
      // Fall back to query flag even if settings write fails
    }
    const url = new URL(window.location.href)
    url.searchParams.set('safeMode', '1')
    window.location.href = url.toString()
  }

  handleEmergencyExport = async () => {
    this.setState({ exporting: true })
    try {
      const [notes, folders, tasks, shelves, vaultItems, commands, plugins, settings] =
        await Promise.all([
          db.notes.toArray(),
          db.folders.toArray(),
          db.tasks.toArray(),
          db.shelves.toArray(),
          db.vaultItems.toArray(),
          db.commands.toArray(),
          db.plugins.toArray(),
          db.settings.get('preferences'),
        ])
      const payload = JSON.stringify(
        {
          app: 'tarz',
          emergencyExport: true,
          exportedAt: new Date().toISOString(),
          notes,
          folders,
          tasks,
          shelves,
          vaultItems,
          commands,
          plugins,
          settings,
        },
        null,
        2
      )
      const blob = new Blob([payload], { type: 'application/json' })
      await triggerBlobDownload(blob, `tarz-emergency-backup-${Date.now()}.json`)
      this.setState({ exported: true })
    } catch (err) {
      this.setState({
        errorMessage: err instanceof Error ? err.message : 'Emergency export failed',
      })
    } finally {
      this.setState({ exporting: false })
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div
        className="flex min-h-[60dvh] w-full flex-col items-center justify-center px-6 py-10 text-center"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
      >
        <div
          className="tarz-card flex w-full max-w-[360px] flex-col items-center gap-3 p-6"
          style={{ border: '1px solid var(--border-strong)' }}
        >
          <span
            className="flex h-12 w-12 items-center justify-center rounded-full"
            style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
          >
            <AlertTriangle className="h-6 w-6" strokeWidth={2} />
          </span>

          <h2 className="text-[17px] font-semibold">
            {this.props.label ? `${this.props.label} hit a snag` : 'Something went wrong'}
          </h2>
          <p className="text-[12.5px] leading-relaxed break-words max-w-full" style={{ color: 'var(--ink-secondary)' }}>
            Your notes and data are safe on this device.
            {this.state.errorMessage ? ` (${this.state.errorMessage.slice(0, 120)})` : ''}
          </p>

          <div className="mt-2 flex w-full flex-col gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex h-[44px] w-full items-center justify-center gap-2 rounded-full text-[13.5px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
            >
              <RotateCcw className="h-4 w-4" />
              Reload View
            </button>

            <button
              type="button"
              onClick={() => void this.handleSafeMode()}
              className="flex h-[44px] w-full items-center justify-center gap-2 rounded-full text-[13.5px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
            >
              <ShieldAlert className="h-4 w-4" />
              Restart in Safe Mode
            </button>

            <button
              type="button"
              disabled={this.state.exporting}
              onClick={() => void this.handleEmergencyExport()}
              className="flex h-[44px] w-full items-center justify-center gap-2 rounded-full text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent-coral-soft)',
                color: 'var(--accent-coral)',
              }}
            >
              <Download className="h-4 w-4" />
              {this.state.exported
                ? 'Backup Exported!'
                : this.state.exporting
                ? 'Exporting...'
                : 'Emergency Export All Data (.json)'}
            </button>
          </div>
        </div>
      </div>
    )
  }
}
