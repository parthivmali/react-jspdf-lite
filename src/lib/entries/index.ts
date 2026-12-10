// jspdf-lite — main entry: document, pages, standard-font text, shapes, colours, output.
export { PdfError, type PdfErrorCode, type PdfWarning } from '../errors.js'
export type { Color } from '../core/color.js'
export type { Unit, PageFormat, Orientation } from '../core/units.js'
export {
  createPdf, addPage, insertPage, deletePage, movePage, setPage, getNumberOfPages, getPageInfo,
  setDrawColor, setFillColor, setTextColor, setLineWidth, setLineCap, setLineJoin, setLineMiterLimit,
  setLineDashPattern, setCharSpace, setLineHeightFactor, setFontSize, getFontSize, getLineHeight,
  saveGraphicsState, restoreGraphicsState, setDocumentProperties, setLanguage, setCreationDate, setFileId,
  putTotalPages,
  type PdfDocument, type CreatePdfOptions, type PageInfo, type DocumentProperties, type FontStyle,
  type LineCap, type LineJoin, type FontFace, type Resource, type OutputContext, type OutputHook,
} from '../core/document.js'
export { setFont, getFont, getFontList } from '../text/standard-fonts.js'
export { getTextWidth, getTextDimensions, splitTextToSize, type MeasureOptions } from '../text/measure.js'
export { text, type TextOptions, type RenderingMode } from '../text/text.js'
export {
  line, lines, rect, roundedRect, ellipse, circle, triangle, moveTo, lineTo, curveTo, closePath, paint, clip,
  type PaintStyle,
} from '../draw/shapes.js'
export { toBytes, toArrayBuffer, toBlob, toDataUri } from '../output/build.js'
export type { Compressor } from '../pdf/writer.js'
