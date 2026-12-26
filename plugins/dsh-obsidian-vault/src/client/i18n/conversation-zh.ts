/**
 * Simplified Chinese copy for the DSH conversation adapters. Keys belong to
 * this namespace so feature work can extend the shared {@link Dict} without
 * editing the common dictionary.
 * @module dsh-obsidian-vault/client/i18n/conversation-zh
 */
export const CONVERSATION_ZH = {
  // Context-menu entries shared by the explorer, the reading view and Pur Studio.
  addToConversation: '添加到对话',
  addToConversationEllipsis: '添加到对话…',
  addToOtherConversation: '添加到其他对话…',
  addSelectionToConversation: '将选段添加到对话',
  addSelectionToConversationEllipsis: '将选段添加到对话…',
  // Pur menu entries reach the label reader as `pur.<labelKey>`.
  'pur.addToConversation': '添加到对话',
  'pur.addToConversationChoose': '添加到对话…',
  'pur.addToOtherConversation': '添加到其他对话…',
  // Quote block and its compact composer summary.
  convQuoteHeading: '知识库选段',
  convQuotePath: '路径：',
  convQuoteTitle: '标题：',
  convQuoteSection: '章节：',
  // Target chooser.
  convLinkTitle: '添加到对话',
  convLinkHint: '插入到目标对话的输入框草稿，不会自动发送',
  convLinkSearchPlaceholder: '搜索对话',
  convLinkListLabel: '可添加的对话',
  convLinkCurrent: '当前',
  convLinkUngrouped: '未分组',
  convLinkEmpty: '没有可添加的对话',
  convLinkNoMatch: '没有匹配的对话',
  convLinkNew: '新建对话',
  convLinkNewWorkspace: '工作区：{workspace}',
  convLinkNoWorkspace: '没有可用工作区，无法新建对话',
  convLinkAdding: '正在添加…',
  // Failures and fallbacks reported in the dialog or the page error bar.
  convUnavailable: '对话服务不可用，无法添加到对话',
  convErrorEmpty: '没有可添加的内容',
  convErrorSession: '无法打开目标对话：{detail}',
  convErrorCreate: '无法新建对话：{detail}',
  convErrorLocked: '目标对话的输入框当前不可编辑（可能正在发送或只读）',
  convErrorInsert: '无法把内容插入目标对话草稿',
  convErrorOpen: '内容已插入，但无法打开目标对话：{detail}',
  convErrorUnexpected: '添加到对话失败：{detail}',
  convErrorImageRead: '读取图片失败：{detail}',
  convErrorImageType: '暂不支持把该格式的图片添加到对话：{detail}',
  convErrorImageSize: '图片过大（{size}），超过上限 {limit}',
  convErrorImageCount: '一次最多添加 {count} 张图片',
  convErrorAttachmentUnsupported: '当前 DSH 版本不支持把图片作为附件添加到对话',
  convFallbackImage: '当前 DSH 版本不支持直接添加图片附件，已改为引用图片路径',
} as const
