/** Machine-readable error codes thrown by jspdf-lite. */
export type PdfErrorCode =
  | 'E_ARGUMENT'
  | 'E_NUMBER'
  | 'E_COLOR'
  | 'E_UNIT'
  | 'E_FORMAT'
  | 'E_PAGE'
  | 'E_FONT'
  | 'E_STATE'
  | 'E_LIMIT'
  | 'E_IMAGE'
  | 'E_PLATFORM'

/**
 * The single error class thrown by jspdf-lite. Check `code` rather than the message, which may change.
 *
 * @example
 * try { setPage(doc, 99) } catch (e) { if (e instanceof PdfError && e.code === 'E_PAGE') { ... } }
 */
export class PdfError extends Error {
  /** Stable machine-readable code. */
  readonly code: PdfErrorCode

  constructor(code: PdfErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'PdfError'
    this.code = code
  }
}

/** A non-fatal problem reported through the `onWarning` document option. */
export interface PdfWarning {
  /** Stable machine-readable code, e.g. `W_UNMAPPABLE_CHAR`. */
  code: string
  /** Human-readable explanation. */
  message: string
}
