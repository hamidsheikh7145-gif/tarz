import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { SpringSheet } from './SpringSheet'
import { SPRINGS, TAP_SCALE } from '../lib/motion'

export interface PromptField {
  key: string
  label: string
  type?: 'text' | 'number' | 'select' | 'textarea'
  placeholder?: string
  defaultValue?: string | number
  options?: string[]
}

export interface ActivePromptRequest {
  title: string
  fields: PromptField[]
  resolve: (result: Record<string, string> | null) => void
}

interface PromptFormSheetProps {
  request: ActivePromptRequest | null
  onClose: () => void
}

export function PromptFormSheet({ request, onClose }: PromptFormSheetProps) {
  const [values, setValues] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!request) return
    const init: Record<string, string> = {}
    for (const f of request.fields) {
      init[f.key] =
        f.defaultValue !== undefined
          ? String(f.defaultValue)
          : f.type === 'select' && f.options?.length
          ? f.options[0]
          : ''
    }
    setValues(init)
  }, [request])

  const handleCancel = () => {
    request?.resolve(null)
    onClose()
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    request?.resolve({ ...values })
    onClose()
  }

  return (
    <SpringSheet
      open={request !== null}
      onClose={handleCancel}
      ariaLabel={request?.title || 'Input'}
    >
      {request && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 pb-2">
          <h3 className="px-1 text-[17px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            {request.title}
          </h3>

          {request.fields.map((field, idx) => (
            <label key={field.key} className="flex flex-col gap-1">
              <span
                className="px-1 text-[11.5px] font-semibold"
                style={{ color: 'var(--ink-secondary)' }}
              >
                {field.label}
              </span>
              {field.type === 'select' ? (
                <select
                  value={values[field.key] ?? ''}
                  onChange={(e) => setValues((p) => ({ ...p, [field.key]: e.target.value }))}
                  className="h-[44px] rounded-[14px] px-3 text-[14.5px] font-medium outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    border: '1px solid var(--border-strong)',
                  }}
                >
                  {(field.options ?? []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : field.type === 'textarea' ? (
                <textarea
                  autoFocus={idx === 0}
                  rows={3}
                  value={values[field.key] ?? ''}
                  placeholder={field.placeholder}
                  onChange={(e) => setValues((p) => ({ ...p, [field.key]: e.target.value }))}
                  className="rounded-[14px] p-3 text-[14.5px] outline-none resize-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    border: '1px solid var(--border-strong)',
                  }}
                />
              ) : (
                <input
                  autoFocus={idx === 0}
                  type={field.type === 'number' ? 'number' : 'text'}
                  value={values[field.key] ?? ''}
                  placeholder={field.placeholder}
                  onChange={(e) => setValues((p) => ({ ...p, [field.key]: e.target.value }))}
                  className="h-[44px] rounded-[14px] px-3.5 text-[15px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    border: '1px solid var(--border-strong)',
                  }}
                />
              )}
            </label>
          ))}

          <div className="mt-2 flex items-center gap-2.5">
            <motion.button
              type="button"
              whileTap={{ scale: TAP_SCALE.button }}
              transition={SPRINGS.tap}
              onClick={handleCancel}
              className="flex-1 h-[46px] rounded-full text-[14.5px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
            >
              Cancel
            </motion.button>
            <motion.button
              type="submit"
              whileTap={{ scale: TAP_SCALE.button }}
              transition={SPRINGS.tap}
              className="flex-1 h-[46px] rounded-full text-[14.5px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
            >
              Continue
            </motion.button>
          </div>
        </form>
      )}
    </SpringSheet>
  )
}
