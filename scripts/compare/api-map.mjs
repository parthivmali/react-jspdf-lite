// Maps every public API item of jspdf 4.2.1 + jspdf-autotable 5.0.9 (from docs/measurements/jspdf-api.json)
// to the jspdf-lite milestone that delivers it and, where one exists, the new-API function.
// `scripts/compare/api-coverage.mjs` fails when any inventory item is unmapped.
//
// Keys: `jspdf:Owner.member`, `jspdf:Owner=value` (union values), `autotable:Owner.member`,
//       `runtime:<group>.member` (live jsPDF instance), `extra:...` (behaviour not visible to reflection).
// `Owner.*` / `Owner=*` match every member / value of an owner.
// Row: [keys, milestone, new-API function(s), note?, { compat: true }?]. `{ compat: true }` marks rows that the
// jsPDF-shaped `jspdf-lite/compat` class provides today; api-coverage.mjs verifies every member of such a row by
// reflecting over the built class, and fails when a flagged member is missing or an unflagged one is present.
// The remaining items arrive with their milestone.

export const EXTRA = [
  'extra:doc.autoTable', 'extra:doc.lastAutoTable', 'extra:doc.previousAutoTable',
  'extra:jsPDF.API.autoTable', 'extra:hotfix.px_scaling', 'extra:hotfix.scale_text', 'extra:hotfix.fill_close',
  'extra:legacy.text(x,y,text)', 'extra:output.filename-option',
]

/** @type {[string, string, string, string?, { compat?: boolean }?][]} */
export const ROWS = [
  // ---- M1: done in the new API ------------------------------------------------------------------
  ['jspdf:jsPDF.addPage', 'M1', 'addPage', '', { compat: true }],
  ['jspdf:jsPDF.insertPage', 'M1', 'insertPage', '', { compat: true }],
  ['jspdf:jsPDF.deletePage', 'M1', 'deletePage', '', { compat: true }],
  ['jspdf:jsPDF.movePage', 'M1', 'movePage', '', { compat: true }],
  ['jspdf:jsPDF.setPage', 'M1', 'setPage', '', { compat: true }],
  ['jspdf:jsPDF.getNumberOfPages', 'M1', 'getNumberOfPages', '', { compat: true }],
  ['jspdf:jsPDF.getPageInfo jspdf:jsPDF.getCurrentPageInfo', 'M1', 'getPageInfo', '', { compat: true }],
  ['jspdf:jsPDF.text', 'M1', 'text', '', { compat: true }],
  ['jspdf:jsPDF.getTextWidth', 'M1', 'getTextWidth', '', { compat: true }],
  ['jspdf:jsPDF.getTextDimensions', 'M1', 'getTextDimensions', '', { compat: true }],
  ['jspdf:jsPDF.splitTextToSize', 'M1', 'splitTextToSize', '', { compat: true }],
  ['jspdf:jsPDF.setFont', 'M1', 'setFont', '', { compat: true }],
  ['jspdf:jsPDF.getFont', 'M1', 'getFont', '', { compat: true }],
  ['jspdf:jsPDF.getFontList', 'M1', 'getFontList', '', { compat: true }],
  ['jspdf:jsPDF.setFontSize', 'M1', 'setFontSize', '', { compat: true }],
  ['jspdf:jsPDF.getFontSize', 'M1', 'getFontSize', '', { compat: true }],
  ['jspdf:jsPDF.setTextColor', 'M1', 'setTextColor', '', { compat: true }],
  ['jspdf:jsPDF.setDrawColor', 'M1', 'setDrawColor', '', { compat: true }],
  ['jspdf:jsPDF.setFillColor', 'M1', 'setFillColor', '', { compat: true }],
  ['jspdf:jsPDF.setLineWidth', 'M1', 'setLineWidth', '', { compat: true }],
  ['jspdf:jsPDF.setLineCap', 'M1', 'setLineCap', '', { compat: true }],
  ['jspdf:jsPDF.setLineJoin', 'M1', 'setLineJoin', '', { compat: true }],
  ['jspdf:jsPDF.setLineMiterLimit runtime:instance.setMiterLimit', 'M1', 'setLineMiterLimit', '', { compat: true }],
  ['jspdf:jsPDF.setLineDashPattern runtime:instance.setLineDash', 'M1', 'setLineDashPattern', '', { compat: true }],
  ['jspdf:jsPDF.setCharSpace', 'M1', 'setCharSpace', '', { compat: true }],
  ['jspdf:jsPDF.setLineHeightFactor', 'M1', 'setLineHeightFactor', '', { compat: true }],
  ['jspdf:jsPDF.getLineHeight', 'M1', 'getLineHeight', '', { compat: true }],
  ['jspdf:jsPDF.saveGraphicsState', 'M1', 'saveGraphicsState', '', { compat: true }],
  ['jspdf:jsPDF.restoreGraphicsState', 'M1', 'restoreGraphicsState', '', { compat: true }],
  ['jspdf:jsPDF.setDocumentProperties jspdf:jsPDF.setProperties jspdf:DocumentProperties.*', 'M1', 'setDocumentProperties', '', { compat: true }],
  ['jspdf:jsPDF.setCreationDate', 'M1', 'setCreationDate', '', { compat: true }],
  ['jspdf:jsPDF.setFileId', 'M1', 'setFileId', '', { compat: true }],
  ['jspdf:jsPDF.setLanguage', 'M1', 'setLanguage', '', { compat: true }],
  ['jspdf:jsPDF.putTotalPages', 'M1', 'putTotalPages', '', { compat: true }],
  ['jspdf:jsPDF.line', 'M1', 'line', '', { compat: true }],
  ['jspdf:jsPDF.lines', 'M1', 'lines', '', { compat: true }],
  ['jspdf:jsPDF.rect', 'M1', 'rect', '', { compat: true }],
  ['jspdf:jsPDF.roundedRect', 'M1', 'roundedRect', '', { compat: true }],
  ['jspdf:jsPDF.ellipse', 'M1', 'ellipse', '', { compat: true }],
  ['jspdf:jsPDF.circle', 'M1', 'circle', '', { compat: true }],
  ['jspdf:jsPDF.triangle', 'M1', 'triangle', '', { compat: true }],
  ['jspdf:jsPDF.moveTo', 'M1', 'moveTo', '', { compat: true }],
  ['jspdf:jsPDF.lineTo', 'M1', 'lineTo', '', { compat: true }],
  ['jspdf:jsPDF.curveTo', 'M1', 'curveTo', '', { compat: true }],
  ['jspdf:jsPDF.close', 'M1', 'closePath', '', { compat: true }],
  ['jspdf:jsPDF.stroke jspdf:jsPDF.fill jspdf:jsPDF.fillEvenOdd jspdf:jsPDF.fillStroke jspdf:jsPDF.fillStrokeEvenOdd jspdf:jsPDF.discardPath', 'M1', 'paint', '', { compat: true }],
  ['jspdf:jsPDF.clip jspdf:jsPDF.clipEvenOdd', 'M1', 'clip', '', { compat: true }],
  ['jspdf:jsPDF.output runtime:output.arraybuffer', 'M1', 'toArrayBuffer', '', { compat: true }],
  ['runtime:output.blob', 'M1', 'toBlob', '', { compat: true }],
  ['runtime:output.datauristring runtime:output.dataurlstring', 'M1', 'toDataUri', '', { compat: true }],
  ['runtime:output.bloburi runtime:output.bloburl', 'M1', 'toObjectUrl', '', { compat: true }],
  ['runtime:output.dataurlnewwindow runtime:output.pdfobjectnewwindow runtime:output.pdfjsnewwindow', 'M1', 'openInNewWindow', 'opens a blob: URL; no HTML is written into the window (GHSA-wfv2)', { compat: true }],
  ['jspdf:jsPDF.save', 'M1', 'save saveToFile', '', { compat: true }],
  ['jspdf:jsPDFOptions.orientation jspdf:jsPDFOptions.unit jspdf:jsPDFOptions.format jspdf:jsPDFOptions.compress jspdf:jsPDFOptions.putOnlyUsedFonts', 'M1', 'createPdf', '', { compat: true }],
  ['jspdf:TextOptionsLight.align jspdf:TextOptionsLight.angle jspdf:TextOptionsLight.baseline jspdf:TextOptionsLight.charSpace jspdf:TextOptionsLight.horizontalScale jspdf:TextOptionsLight.lineHeightFactor jspdf:TextOptionsLight.maxWidth jspdf:TextOptionsLight.renderingMode jspdf:TextOptions.*', 'M1', 'text', '', { compat: true }],

  // ---- M2: tables (AutoTable) and images -------------------------------------------------------
  ['autotable:__functions.autoTable extra:doc.autoTable extra:doc.lastAutoTable extra:doc.previousAutoTable extra:jsPDF.API.autoTable', 'M2', '', '/table autoTable(doc, options) → result with finalY'],
  ['autotable:__functions.applyPlugin', 'M2', '', 'compat: adds doc.autoTable to the compat class'],
  ['autotable:UserOptions.* autotable:Settings.* autotable:StylesProps.* autotable:Styles.* autotable:HookProps.* autotable:HookData.* autotable:CellHookData.* autotable:ContentInput.* autotable:ContentSettings.* autotable:TableInput.* autotable:MarginPadding.* autotable:LineWidths.* autotable:Pos.* autotable:CellDef.*', 'M2', '', '/table options, styles, hooks'],
  ['autotable:Table.* autotable:Row.* autotable:Cell.* autotable:Column.* autotable:DocHandler.* autotable:HtmlRowInput.*', 'M2', '', 'table model objects exposed to hooks'],
  ['autotable:Section=* autotable:FontStyle=* autotable:StandardFontType=* autotable:HAlignType=* autotable:VAlignType=* autotable:OverflowType=* autotable:CellWidthType=* autotable:ThemeType=* autotable:PageBreakType=* autotable:RowPageBreakType=* autotable:TableWidthType=* autotable:ShowHeadType=* autotable:ShowFootType=* autotable:HorizontalPageBreakBehaviourType=*', 'M2', '', 'option values'],
  ['jspdf:jsPDF.addImage jspdf:jsPDF.getImageProperties jspdf:ImageOptions.* jspdf:ImageProperties.* jspdf:RGBAData.* jspdf:ImageCompression=* jspdf:ColorSpace=*', 'M2', '', '/image: JPEG, PNG (alpha, palette, 16-bit, interlace), RGBA pixels, aliases, rotation, compression'],
  ['jspdf:ImageFormat=RGBA jspdf:ImageFormat=UNKNOWN jspdf:ImageFormat=PNG jspdf:ImageFormat=JPG jspdf:ImageFormat=JPEG jspdf:ImageFormat=JPEG2000', 'M2', '', 'JPEG2000 embedded as JPXDecode pass-through'],
  ['runtime:instance.processJPEG runtime:instance.processPNG runtime:instance.processRGBA runtime:instance.processDataByFilters runtime:instance.loadImageFile runtime:instance.image_compression runtime:instance.color_spaces runtime:instance.decode', 'M2', '', 'compat wrappers over /image'],

  // ---- M3: fonts, links, outline, graphics state, compat class ---------------------------------
  ['jspdf:jsPDF.constructor jspdf:jsPDF.version jspdf:jsPDF.internal runtime:static.version runtime:static.getPageSize runtime:pageSize.* runtime:internal.f2 runtime:internal.f3 runtime:internal.getCharSpace runtime:internal.getCoordinateString runtime:internal.getCurrentPageInfo runtime:internal.getFont runtime:internal.getFontSize runtime:internal.getHorizontalCoordinate runtime:internal.getLineHeight runtime:internal.getLineHeightFactor runtime:internal.getLineWidth runtime:internal.getNumberOfPages runtime:internal.getPDFVersion runtime:internal.getPageInfo runtime:internal.getPageInfoByObjId runtime:internal.getStyle runtime:internal.getTextColor runtime:internal.getVerticalCoordinate runtime:internal.getVerticalCoordinateString runtime:internal.hasHotfix runtime:internal.out runtime:internal.output runtime:internal.pageSize runtime:internal.pages runtime:internal.pdfEscape runtime:internal.scaleFactor runtime:internal.write', 'M3', '', '/compat: jsPDF-shaped class (options and positional constructor, static version/getPageSize), doc.internal as far as it is backed, internal.pageSize', { compat: true }],
  ['jspdf:jsPDF.API jspdf:jsPDFAPI.* runtime:static.API jspdf:PubSub.* runtime:api.events runtime:internal.*', 'M3', '', '/compat: plugin API (jsPDF.API, events) and the rest of doc.internal (object table, streams, encryption)'],
  ['jspdf:jsPDF.compatAPI jspdf:jsPDF.advancedAPI jspdf:jsPDF.isAdvancedAPI', 'M3', '', 'compat: advanced API mode (PDF coordinate space)'],
  ['jspdf:jsPDFOptions.precision jspdf:jsPDFOptions.floatPrecision jspdf:jsPDFOptions.filters jspdf:jsPDFOptions.userUnit jspdf:jsPDFOptions.hotfixes extra:hotfix.px_scaling', 'M3', '', 'compat constructor options; px_scaling is the only hotfix with an effect (others are reported by internal.hasHotfix)', { compat: true }],
  ['extra:hotfix.scale_text extra:hotfix.fill_close', 'M3', '', 'compat hotfixes that change text scaling and fill+close behaviour'],
  ['jspdf:TextOptionsLight.flags jspdf:TextOptionsLight.rotationDirection extra:legacy.text(x,y,text) extra:output.filename-option runtime:output.datauri runtime:output.dataurl', 'M3', '', 'compat text/output variants', { compat: true }],
  ['jspdf:jsPDF.getCharSpace jspdf:jsPDF.getCreationDate jspdf:jsPDF.getDrawColor jspdf:jsPDF.getFileId jspdf:jsPDF.getFillColor jspdf:jsPDF.getLineHeightFactor jspdf:jsPDF.getLineWidth jspdf:jsPDF.getTextColor jspdf:jsPDF.getStyle', 'M3', '', 'state getters', { compat: true }],
  ['jspdf:jsPDF.getCharWidthsArray jspdf:jsPDF.getStringUnitWidth', 'M3', '', 'measurement helpers', { compat: true }],
  ['jspdf:jsPDF.calculateLineHeight', 'M3', '', 'measurement helper'],
  ['jspdf:jsPDF.f2 jspdf:jsPDF.f3 runtime:instance.hpf runtime:instance.roundToPrecision runtime:instance.setPrecision runtime:instance.scale jspdf:jsPDF.getHorizontalCoordinateString jspdf:jsPDF.getVerticalCoordinateString jspdf:jsPDF.pdfEscape runtime:instance.comment runtime:instance.setDefaultPathOperation jspdf:jsPDF.CapJoinStyles', 'M3', '', 'compat low-level helpers (comment() writes a real PDF comment, jsPDF writes an invalid # line)', { compat: true }],
  ['runtime:instance.pdfEscape16', 'M3', '', 'compat: hex-encoded text for Unicode fonts (arrives with /fonts)'],
  ['runtime:instance.getPageWidth runtime:instance.getPageHeight runtime:instance.setPageWidth runtime:instance.setPageHeight jspdf:PageInfo.*', 'M3', '', 'page size getters/setters', { compat: true }],
  ['jspdf:jsPDF.path', 'M3', '', 'path from an op list', { compat: true }],
  ['jspdf:jsPDF.addFont jspdf:jsPDF.addFileToVFS jspdf:jsPDF.existsFileInVFS jspdf:jsPDF.getFileFromVFS runtime:instance.TTFFont jspdf:Font.*', 'M3', '', '/fonts: TrueType subset, Identity-H, ToUnicode; VFS in compat'],
  ['jspdf:jsPDF.loadFile jspdf:jsPDF.allowFsRead', 'M3', '', 'compat; Node file reads only for allow-listed paths (GHSA-f8cm)'],
  ['jspdf:jsPDF.link jspdf:jsPDF.textWithLink jspdf:TextWithLinkOptions.*', 'M3', '', '/links'],
  ['jspdf:jsPDF.outline jspdf:Outline.* jspdf:OutlineItem.* jspdf:OutlineOptions.*', 'M3', '', '/outline (bookmarks)'],
  ['jspdf:jsPDF.setGState jspdf:jsPDF.addGState jspdf:jsPDF.GState jspdf:GState.*', 'M3', '', '/gstate: opacity'],
  ['jspdf:jsPDF.setCurrentTransformationMatrix jspdf:jsPDF.Matrix jspdf:jsPDF.matrixMult jspdf:jsPDF.unitMatrix runtime:instance.identityMatrix jspdf:Matrix.* jspdf:Point.* jspdf:Rectangle.*', 'M3', '', 'transforms'],

  // ---- M4: document features --------------------------------------------------------------------
  ['jspdf:jsPDF.setDisplayMode jspdf:jsPDF.viewerPreferences jspdf:ViewerPreferencesInput.*', 'M4', '', '/viewer'],
  ['jspdf:jsPDF.autoPrint jspdf:AutoPrintInput.*', 'M4', '', '/viewer'],
  ['jspdf:jsPDF.createAnnotation jspdf:Annotation.*', 'M4', '', '/annotations'],
  ['jspdf:jsPDF.addMetadata', 'M4', '', '/metadata (XMP, escaped: GHSA-vm32)'],
  ['jspdf:jsPDF.ShadingPattern jspdf:jsPDF.TilingPattern jspdf:jsPDF.addShadingPattern jspdf:jsPDF.beginTilingPattern jspdf:jsPDF.endTilingPattern jspdf:Pattern.* jspdf:PatternData.* jspdf:ShadingPatterStop.* jspdf:ShadingPatternType=* jspdf:ShadingPattern.* jspdf:TilingPattern.*', 'M4', '', '/patterns'],
  ['jspdf:jsPDF.beginFormObject jspdf:jsPDF.endFormObject jspdf:jsPDF.doFormObject jspdf:jsPDF.getFormObject', 'M4', '', 'form XObjects'],
  ['autotable:UserOptions.html autotable:UserOptions.useCss autotable:UserOptions.includeHiddenHtml autotable:Settings.useCss autotable:Settings.includeHiddenHtml', 'M4', '', '/table/html'],
  ['jspdf:jsPDF.addJS', 'M4', '', '/js (escaped string object: GHSA-9vjf)'],
  ['jspdf:jsPDF.setHeaderFunction jspdf:jsPDF.cellAddPage jspdf:jsPDF.cell jspdf:jsPDF.table jspdf:jsPDF.setTableHeaderRow jspdf:jsPDF.printHeaderRow jspdf:TableRowData.* jspdf:TableCellData.* jspdf:TableConfig.* jspdf:CellConfig.*', 'M4', '', 'legacy cell()/table() in compat'],

  // ---- M5: heavy modules ------------------------------------------------------------------------
  ['jspdf:ImageFormat=GIF87a jspdf:ImageFormat=GIF89a jspdf:ImageFormat=WEBP jspdf:ImageFormat=BMP jspdf:ImageFormat=TIFF runtime:instance.processBMP runtime:instance.processGIF87A runtime:instance.processGIF89A runtime:instance.processWEBP', 'M5', '', '/image-extra (dimension limits: GHSA-67pg, GHSA-95fx)'],
  ['jspdf:jsPDF.addField jspdf:jsPDF.AcroForm runtime:instance.AcroFormAppearance runtime:static.AcroForm runtime:acroForm.* runtime:instance.PDFObject runtime:instance.AcroFormButton runtime:instance.AcroFormCheckBox runtime:instance.AcroFormChoiceField runtime:instance.AcroFormComboBox runtime:instance.AcroFormEditBox runtime:instance.AcroFormListBox runtime:instance.AcroFormPasswordField runtime:instance.AcroFormPushButton runtime:instance.AcroFormRadioButton runtime:instance.AcroFormTextField jspdf:AcroFormField.* jspdf:AcroFormChoiceField.* jspdf:AcroFormListBox.* jspdf:AcroFormComboBox.* jspdf:AcroFormEditBox.* jspdf:AcroFormButton.* jspdf:AcroFormPushButton.* jspdf:AcroFormChildClass.* jspdf:AcroFormRadioButton.* jspdf:AcroFormCheckBox.* jspdf:AcroFormTextField.* jspdf:AcroFormPasswordField.*', 'M5', '', '/forms'],
  ['jspdf:jsPDFOptions.encryption jspdf:EncryptionOptions.*', 'M5', '', '/encrypt'],
  ['jspdf:jsPDF.addSvgAsImage', 'M5', '', '/svg (vector, no canvg)'],
  ['jspdf:jsPDF.processArabic jspdf:jsPDF.setR2L jspdf:jsPDF.getR2L runtime:static.__bidiEngine__ jspdf:TextOptionsLight.isInputVisual jspdf:TextOptionsLight.isOutputVisual jspdf:TextOptionsLight.isInputRtl jspdf:TextOptionsLight.isOutputRtl jspdf:TextOptionsLight.isSymmetricSwapping autotable:TextOptions.*', 'M5', '', '/rtl (Arabic shaping + BiDi)'],
  ['jspdf:jsPDF.context2d jspdf:jsPDF.canvas jspdf:Context2d.* jspdf:Gradient.* runtime:context2d.*', 'M5', '', '/context2d'],

  // ---- M6: html() -------------------------------------------------------------------------------
  ['jspdf:jsPDF.html jspdf:HTMLOptions.* jspdf:Html2CanvasOptions.* jspdf:HTMLWorker.* jspdf:HTMLWorkerProgress.* jspdf:HTMLOptionImage.* jspdf:HTMLFontFace.*', 'M6', '', '/html (vector, sandboxed iframe)'],

  // ---- Private plugin namespaces (jsPDF marks them internal with "__") ---------------------------
  ['runtime:api.__acroform__ runtime:api.__addimage__ runtime:api.__arabicParser__ runtime:api.__fontmetrics__', 'M3', '', 'internal: private namespaces of jsPDF plugins; their behaviour is covered by the public items above'],
]
