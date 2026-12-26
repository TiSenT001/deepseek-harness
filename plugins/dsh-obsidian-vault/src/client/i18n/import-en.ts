/**
 * English copy for Markdown import.
 * @module dsh-obsidian-vault/client/i18n/import-en
 */
export const IMPORT_EN = {
  markdownImportTitle: 'Import Markdown',
  markdownImportMenu: 'Import Markdown files…',
  markdownImportChooseFiles: 'Choose Markdown files',
  markdownImportDropHint: 'Or drop .md / .markdown files here',
  markdownImportListLabel: 'Files to import',
  markdownImportSelectedCount: '{count} selected',
  markdownImportEmpty: 'No files selected yet',
  markdownImportFolder: 'Target folder',
  markdownImportRenameHint: 'Matching names are renamed automatically; existing notes are never overwritten.',
  markdownImportAttachmentsHint: 'Only Markdown text is imported; attachments such as images are not copied and existing reference paths stay unchanged.',
  markdownImportAction: 'Import',
  markdownImportBusy: 'Importing…',
  markdownImportProgress: 'Importing {done}/{total}…',
  markdownImportFailedTitle: 'These files could not be imported',
  markdownImportPartial: 'Imported {done}; {failed} failed.',
  markdownImportFailed: 'Import failed: {error}',
  markdownImportUnsupported: 'Ignored unsupported files: {names} (only .md and .markdown are supported)',
  markdownImportRemoveNamed: 'Remove {name}',
  markdownImportFallbackName: 'Untitled note',
  markdownImportReasonUnsupported: 'Not a Markdown file',
  markdownImportReasonTooLarge: 'File exceeds the per-note size limit ({limit})',
  markdownImportReasonDecode: 'Could not decode the file (UTF-8, GB18030, and GBK are supported)',
  markdownImportReasonCreate: 'Could not create the note file',
  markdownImportReasonSave: 'Could not save the note; the newly created empty file was removed',
  markdownImportReasonSaveCleanup: 'Could not save the note, and removing the new empty file failed; check the vault manually',
  markdownImportReasonRead: 'Could not read the local file',
} as const
