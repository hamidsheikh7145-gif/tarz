import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Trash2, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useMediaUrl } from '../lib/media'
import { SPRINGS, TAP_SCALE } from '../lib/motion'

export interface LightboxTarget {
  src: string // `tarz-media://<id>` or `https://...`
  alt?: string
  mediaId?: string | null
  onDelete?: () => void
}

interface ImageLightboxProps {
  target: LightboxTarget | null
  onClose: () => void
}

export function ImageLightbox({ target, onClose }: ImageLightboxProps) {
  const [zoomed, setZoomed] = useState(false)
  const resolvedUrl = useMediaUrl(target?.src)

  useEffect(() => {
    setZoomed(false)
  }, [target?.src])

  useEffect(() => {
    if (!target) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onNativeBack = (e: Event) => {
      if (e.defaultPrevented) return
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('tarz:back', onNativeBack)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('tarz:back', onNativeBack)
    }
  }, [target, onClose])

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Image viewer"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(12, 15, 22, 0.92)' }}
          onClick={onClose}
        >
          {/* Floating controls */}
          <div
            className="fixed top-0 left-0 right-0 z-10 flex items-center justify-between px-4 pt-[calc(14px+env(safe-area-inset-top))] pb-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: TAP_SCALE.button }}
                transition={SPRINGS.tap}
                onClick={() => setZoomed((z) => !z)}
                aria-label={zoomed ? 'Zoom out' : 'Zoom in'}
                className="flex h-[40px] w-[40px] items-center justify-center rounded-full cursor-pointer"
                style={{ backgroundColor: 'rgba(255,255,255,0.14)', color: '#FFFFFF' }}
              >
                {zoomed ? <ZoomOut className="h-[18px] w-[18px]" /> : <ZoomIn className="h-[18px] w-[18px]" />}
              </motion.button>
              {target.onDelete && (
                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.button }}
                  transition={SPRINGS.tap}
                  onClick={() => {
                    target.onDelete?.()
                    onClose()
                  }}
                  aria-label="Remove image"
                  className="flex h-[40px] w-[40px] items-center justify-center rounded-full cursor-pointer"
                  style={{ backgroundColor: 'rgba(217, 72, 59, 0.85)', color: '#FFFFFF' }}
                >
                  <Trash2 className="h-[17px] w-[17px]" />
                </motion.button>
              )}
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: TAP_SCALE.button }}
              transition={SPRINGS.tap}
              onClick={onClose}
              aria-label="Close viewer"
              className="flex h-[40px] w-[40px] items-center justify-center rounded-full cursor-pointer"
              style={{ backgroundColor: 'rgba(255,255,255,0.16)', color: '#FFFFFF' }}
            >
              <X className="h-[20px] w-[20px]" />
            </motion.button>
          </div>

          {/* Image surface */}
          <div
            className="flex max-h-[82dvh] max-w-full items-center justify-center overflow-auto no-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            {resolvedUrl ? (
              <motion.img
                src={resolvedUrl}
                alt={target.alt || 'Image'}
                onClick={() => setZoomed((z) => !z)}
                animate={{ scale: zoomed ? 1.85 : 1 }}
                transition={SPRINGS.pill}
                className="max-h-[80dvh] max-w-[92vw] rounded-[18px] object-contain cursor-zoom-in"
                style={{
                  transformOrigin: 'center center',
                  cursor: zoomed ? 'zoom-out' : 'zoom-in',
                }}
              />
            ) : (
              <div className="text-[13px] font-medium text-white/70">Loading image...</div>
            )}
          </div>

          {target.alt && target.alt !== 'image' && (
            <div className="mt-3 max-w-[340px] truncate text-[12.5px] font-medium text-white/75">
              {target.alt}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
