/**
 * Simplified Chinese copy for Markdown import.
 * @module dsh-obsidian-vault/client/i18n/import-zh
 */
export const IMPORT_ZH = {
  markdownImportTitle: '导入 Markdown',
  markdownImportMenu: '导入 Markdown 文件…',
  markdownImportChooseFiles: '选择 Markdown 文件',
  markdownImportDropHint: '或将 .md / .markdown 文件拖到此处',
  markdownImportListLabel: '待导入文件',
  markdownImportSelectedCount: '已选 {count} 个',
  markdownImportEmpty: '尚未选择文件',
  markdownImportFolder: '目标文件夹',
  markdownImportRenameHint: '同名文件将自动改名，不会覆盖。',
  markdownImportAttachmentsHint: '仅导入 Markdown 文本；图片等附件不会复制，原有引用路径保持不变。',
  markdownImportAction: '导入',
  markdownImportBusy: '正在导入…',
  markdownImportProgress: '正在导入 {done}/{total}…',
  markdownImportFailedTitle: '以下文件导入失败',
  markdownImportPartial: '已导入 {done} 个，失败 {failed} 个。',
  markdownImportFailed: '导入失败：{error}',
  markdownImportUnsupported: '已忽略不支持的文件：{names}（仅支持 .md / .markdown）',
  markdownImportRemoveNamed: '移除 {name}',
  markdownImportFallbackName: '未命名笔记',
  markdownImportReasonUnsupported: '不是 Markdown 文件',
  markdownImportReasonTooLarge: '文件超过单篇笔记上限（{limit}）',
  markdownImportReasonDecode: '无法识别文件编码（支持 UTF-8、GB18030、GBK）',
  markdownImportReasonCreate: '无法创建笔记文件',
  markdownImportReasonSave: '保存失败，已清理刚创建的空文件',
  markdownImportReasonSaveCleanup: '保存失败，且清理空文件失败，请手动检查',
  markdownImportReasonRead: '无法读取本地文件',
} as const
