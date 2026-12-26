/**
 * Simplified Chinese copy for the Markdown document editor (Live Preview).
 * Keys here are spread into the main dictionary; `editor-en.ts` must define
 * every key.
 * @module dsh-obsidian-vault/client/i18n/editor-zh
 */

/** Simplified Chinese document-editor copy. */
export const EDITOR_ZH = {
  modeDocument: '文档',
  editorToolbar: '格式工具',
  editorHeading: '标题',
  editorParagraph: '正文',
  editorBold: '加粗',
  editorItalic: '斜体',
  editorStrikethrough: '删除线',
  editorInlineCode: '行内代码',
  editorLink: '链接',
  editorWikilink: '双链',
  editorUnorderedList: '无序列表',
  editorOrderedList: '有序列表',
  editorTaskList: '任务列表',
  editorQuote: '引用',
  editorCodeBlock: '代码块',
  editorTable: '表格',
  editorImage: '图片',
  editorUndo: '撤销',
  editorRedo: '重做',
  editorTaskToggle: '切换任务完成状态',
  editorFrontmatterEdit: '点击编辑属性源码',
  editorTableEdit: '点击编辑表格源码',
  editorCodeEdit: '点击编辑代码块源码',
  editorDocumentLabel: 'Markdown 文档编辑器',
  editorDocumentTruncated: '文件过大，已截断，无法进入文档模式；当前显示只读预览',
  editorImageDefaultName: '{name}-图片',
  editorSearchAll: '全部匹配',
  editorSearchMatchCase: '区分大小写',
  editorSearchRegexp: '正则表达式',
  editorSearchByWord: '全词匹配',
  editorSearchCurrentMatch: '当前匹配',
  editorSearchOnLine: '位于第',
  editorGotoLine: '跳转到行',
  editorGoto: '跳转',
  editorReplacedOnLine: '已替换第 $ 处的匹配',
  editorReplacedMatches: '已替换 $ 处匹配',
} as const
