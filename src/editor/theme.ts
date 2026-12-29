import { EditorView } from '@codemirror/view'

/**
 * CodeMirror 6 theme bound directly to Tarz CSS custom properties.
 * Updates live with zero flicker across all 4 themes and typography sliders.
 */
export const tarzEditorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    color: 'var(--ink-primary)',
    fontFamily: 'var(--editor-font-family, var(--font-ui))',
    fontSize: 'var(--editor-font-size, 16px)',
    lineHeight: 'var(--editor-line-height, 1.65)',
    fontWeight: 'var(--editor-font-weight, 400)',
    fontVariantLigatures: 'var(--editor-ligatures, common-ligatures)',
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-scroller': {
    fontFamily: 'inherit',
    lineHeight: 'inherit',
    overflow: 'visible',
  },
  '.cm-content': {
    padding: '0 0 80px 0',
    caretColor: 'var(--accent-coral)',
    textAlign: 'var(--editor-text-align, left)',
    minHeight: '340px',
    userSelect: 'text',
    WebkitUserSelect: 'text',
  },
  '.cm-line': {
    padding: '1px 0',
  },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--accent-coral-soft) !important',
  },
  '&.cm-focused .cm-selectionBackground': {
    backgroundColor: 'var(--accent-coral-soft) !important',
  },
  '.cm-placeholder': {
    color: 'var(--ink-tertiary)',
    fontStyle: 'normal',
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--accent-coral)',
    borderLeftWidth: '2px',
  },

  /* ── Live Preview Markdown Styles ───────────────────────────── */
  '.tarz-cm-h1': {
    fontSize: '1.42em',
    fontWeight: '700',
    lineHeight: '1.28',
    letterSpacing: '-0.02em',
    paddingTop: '10px',
    paddingBottom: '4px',
  },
  '.tarz-cm-h2': {
    fontSize: '1.2em',
    fontWeight: '600',
    lineHeight: '1.32',
    letterSpacing: '-0.015em',
    paddingTop: '8px',
    paddingBottom: '3px',
  },
  '.tarz-cm-h3': {
    fontSize: '1.06em',
    fontWeight: '600',
    lineHeight: '1.38',
    paddingTop: '6px',
    paddingBottom: '2px',
  },
  '.tarz-cm-quote': {
    borderLeft: '3px solid var(--accent-coral)',
    paddingLeft: '12px',
    color: 'var(--ink-secondary)',
    fontStyle: 'italic',
  },
  '.tarz-cm-codeblock-fence': {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.84em',
    color: 'var(--ink-tertiary)',
    backgroundColor: 'var(--bg-recessed)',
    paddingLeft: '12px',
    paddingRight: '12px',
    borderRadius: '8px',
  },
  '.tarz-cm-codeblock-line': {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.84em',
    lineHeight: '1.55',
    backgroundColor: 'var(--bg-recessed)',
    paddingLeft: '12px',
    paddingRight: '12px',
  },
  '.tarz-cm-inline-code': {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.86em',
    backgroundColor: 'var(--bg-recessed)',
    borderRadius: '6px',
    padding: '1px 5px',
  },
  '.tarz-cm-bold': {
    fontWeight: '700',
  },
  '.tarz-cm-italic': {
    fontStyle: 'italic',
  },
  '.tarz-cm-bold-italic': {
    fontWeight: '700',
    fontStyle: 'italic',
  },
  '.tarz-cm-strike': {
    textDecoration: 'line-through',
    textDecorationThickness: '1.5px',
    opacity: '0.68',
  },
  '.tarz-cm-highlight': {
    backgroundColor: 'var(--highlight-mark)',
    color: 'var(--ink-primary)',
    borderRadius: '5px',
    padding: '0 3px',
  },
  '.tarz-cm-link': {
    color: 'var(--accent-coral)',
    textDecoration: 'underline',
    textDecorationThickness: '1.5px',
    textUnderlineOffset: '2px',
    cursor: 'pointer',
  },
  '.tarz-cm-syntax-muted': {
    color: 'var(--ink-tertiary)',
    fontWeight: '400',
  },
  '.tarz-cm-task-done': {
    textDecoration: 'line-through',
    textDecorationThickness: '1.5px',
    color: 'var(--ink-secondary)',
    opacity: '0.52',
  },
  '.tarz-cm-bullet-dot': {
    display: 'inline-block',
    width: '5.5px',
    height: '5.5px',
    borderRadius: '9999px',
    backgroundColor: 'var(--accent-coral)',
    verticalAlign: 'middle',
    marginRight: '2px',
    transform: 'translateY(-0.08em)',
  },
  /* Inline circular checkbox widget aligned strictly to line-height middle */
  '.tarz-cm-checkbox': {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '26px',
    height: '1.35em',
    padding: '0',
    margin: '0 4px 0 -2px',
    border: 'none',
    background: 'transparent',
    verticalAlign: 'middle',
    cursor: 'pointer',
    transform: 'translateY(-0.06em)',
  },
  '.tarz-cm-checkbox-circle': {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '19px',
    height: '19px',
    borderRadius: '9999px',
    border: '1.5px solid var(--border-strong)',
    backgroundColor: 'var(--bg-surface)',
    transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms ease, border-color 160ms ease',
  },
  '.tarz-cm-checkbox.is-checked .tarz-cm-checkbox-circle': {
    backgroundColor: 'var(--ink-primary)',
    borderColor: 'var(--ink-primary)',
  },
  '.tarz-cm-checkbox:active .tarz-cm-checkbox-circle': {
    transform: 'scale(0.86)',
  },
  '.tarz-cm-wikilink': {
    color: 'var(--accent-coral)',
    backgroundColor: 'var(--accent-coral-soft)',
    borderRadius: '7px',
    padding: '1px 6px',
    fontWeight: '500',
    cursor: 'pointer',
  },
  '.tarz-cm-image-card': {
    display: 'block',
    margin: '10px 0',
    borderRadius: '16px',
    overflow: 'hidden',
    backgroundColor: 'var(--bg-recessed)',
    border: '1px solid var(--border-hairline)',
    boxShadow: 'var(--shadow-card)',
    cursor: 'pointer',
    maxWidth: '100%',
  },
  '.tarz-cm-image-el': {
    display: 'block',
    width: '100%',
    maxHeight: '360px',
    objectFit: 'cover',
  },
  '.tarz-cm-image-missing': {
    padding: '14px 16px',
    fontSize: '12.5px',
    color: 'var(--ink-tertiary)',
  },
})
