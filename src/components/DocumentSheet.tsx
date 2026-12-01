import { useEffect, useRef, useState } from 'react'
import { copyText } from '../lib/clipboard.ts'
import type { JsonObject } from '../types.ts'
import { JsonView } from './JsonView.tsx'

interface DocumentSheetProps {
  document: JsonObject | null
  onClose: () => void
}

export function DocumentSheet({ document, onClose }: DocumentSheetProps) {
  const [copyState, setCopyState] = useState<'copied' | 'failed'>('copied')
  const [copyTarget, setCopyTarget] = useState<string | null>(null)
  const copyTimer = useRef<number | null>(null)

  useEffect(() => {
    if (copyTimer.current !== null) {
      window.clearTimeout(copyTimer.current)
      copyTimer.current = null
    }

    if (!document) {
      return
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (copyTimer.current !== null) {
        window.clearTimeout(copyTimer.current)
        copyTimer.current = null
      }
    }
  }, [document, onClose])

  if (!document) {
    return null
  }

  const documentId = String(document._id ?? '')
  const status = copyTarget === documentId ? copyState : 'idle'

  const copy = async () => {
    const ok = await copyText(JSON.stringify(document, null, 2))
    setCopyTarget(documentId)
    setCopyState(ok ? 'copied' : 'failed')

    if (copyTimer.current !== null) {
      window.clearTimeout(copyTimer.current)
    }
    copyTimer.current = window.setTimeout(() => {
      setCopyTarget(null)
      copyTimer.current = null
    }, 1600)
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Détail du document"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-handle" />
        <header className="sheet-header">
          <div>
            <p className="eyebrow">Document</p>
            <h2>{String(document._id ?? 'Sans identifiant')}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Fermer"
            autoFocus
          >
            ✕
          </button>
        </header>
        <JsonView value={document} />
        <button
          type="button"
          className="button primary full"
          onClick={copy}
          aria-live="polite"
        >
          {status === 'copied'
            ? 'Copié ✓'
            : status === 'failed'
              ? 'Échec de copie'
              : 'Copier le JSON'}
        </button>
      </section>
    </div>
  )
}
