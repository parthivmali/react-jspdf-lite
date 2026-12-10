// Type lock (§14.2): the public signatures users rely on. Checked by `tsc` (npm run typecheck);
// expectTypeOf is a no-op at runtime.
import { describe, expectTypeOf, it } from 'vitest'
import {
  createPdf, getPageInfo, getTextDimensions, splitTextToSize, text, toBlob, toBytes, toDataUri, PdfError,
  type Color, type CreatePdfOptions, type PageInfo, type PaintStyle, type PdfDocument, type PdfErrorCode,
  type TextOptions,
} from 'jspdf-lite'
import { deflate } from 'jspdf-lite/compress'
import { saveToFile } from 'jspdf-lite/node'
import { save } from 'jspdf-lite/browser'

describe('public types', () => {
  it('document creation and output', () => {
    expectTypeOf(createPdf).parameter(0).toEqualTypeOf<CreatePdfOptions | undefined>()
    expectTypeOf(createPdf()).toEqualTypeOf<PdfDocument>()
    expectTypeOf(toBytes).returns.toEqualTypeOf<Uint8Array<ArrayBuffer>>()
    // Found by the Next.js consumer: the bytes must be usable as a Response body and Blob part
    // without casts (TypeScript ≥ 5.7 types typed arrays by their buffer).
    const bytes = toBytes(createPdf())
    expectTypeOf(bytes).toMatchTypeOf<BodyInit>()
    expectTypeOf(bytes).toMatchTypeOf<BlobPart>()
    expectTypeOf(toBlob).returns.toEqualTypeOf<Blob>()
    expectTypeOf(toDataUri).returns.toEqualTypeOf<string>()
    expectTypeOf(saveToFile).returns.toEqualTypeOf<Promise<void>>()
    expectTypeOf(save).returns.toEqualTypeOf<void>()
    expectTypeOf(deflate).toMatchTypeOf<NonNullable<CreatePdfOptions['compress']>>()
  })

  it('options are typed, not any', () => {
    expectTypeOf<TextOptions['align']>().toEqualTypeOf<'left' | 'center' | 'right' | 'justify' | undefined>()
    expectTypeOf<CreatePdfOptions['unit']>().toEqualTypeOf<'pt' | 'mm' | 'cm' | 'in' | 'px' | 'pc' | 'em' | 'ex' | number | undefined>()
    expectTypeOf<Color>().not.toBeAny()
    expectTypeOf<PaintStyle>().toMatchTypeOf<string | null>()
    expectTypeOf(text).returns.toEqualTypeOf<PdfDocument>()
    expectTypeOf(splitTextToSize).returns.toEqualTypeOf<string[]>()
    expectTypeOf(getTextDimensions).returns.toEqualTypeOf<{ w: number; h: number }>()
    expectTypeOf(getPageInfo).returns.toEqualTypeOf<PageInfo>()
  })

  it('errors carry a typed code', () => {
    expectTypeOf<PdfError['code']>().toEqualTypeOf<PdfErrorCode>()
    expectTypeOf<PdfErrorCode>().toMatchTypeOf<string>()
  })
})
