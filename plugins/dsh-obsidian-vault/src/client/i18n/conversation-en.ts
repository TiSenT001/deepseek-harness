/**
 * English copy for the DSH conversation adapters, keyed by the Chinese
 * namespace so a missing translation fails to compile.
 * @module dsh-obsidian-vault/client/i18n/conversation-en
 */
export const CONVERSATION_EN = {
  // Context-menu entries shared by the explorer, the reading view and Pur Studio.
  addToConversation: 'Add to conversation',
  addToConversationEllipsis: 'Add to conversation…',
  addToOtherConversation: 'Add to another conversation…',
  addSelectionToConversation: 'Add selection to conversation',
  addSelectionToConversationEllipsis: 'Add selection to conversation…',
  // Pur menu entries reach the label reader as `pur.<labelKey>`.
  'pur.addToConversation': 'Add to conversation',
  'pur.addToConversationChoose': 'Add to conversation…',
  'pur.addToOtherConversation': 'Add to another conversation…',
  // Quote block and its compact composer summary.
  convQuoteHeading: 'Vault excerpt',
  convQuotePath: 'Path: ',
  convQuoteTitle: 'Title: ',
  convQuoteSection: 'Section: ',
  // Target chooser.
  convLinkTitle: 'Add to conversation',
  convLinkHint: 'Adds to the target composer draft without sending',
  convLinkSearchPlaceholder: 'Search conversations',
  convLinkListLabel: 'Conversations',
  convLinkCurrent: 'Current',
  convLinkUngrouped: 'Ungrouped',
  convLinkEmpty: 'No conversations available',
  convLinkNoMatch: 'No matching conversations',
  convLinkNew: 'New conversation',
  convLinkNewWorkspace: 'Workspace: {workspace}',
  convLinkNoWorkspace: 'No workspace is available for a new conversation',
  convLinkAdding: 'Adding…',
  // Failures and fallbacks reported in the dialog or the page error bar.
  convUnavailable: 'Conversation service is unavailable',
  convErrorEmpty: 'Nothing to add',
  convErrorSession: 'Could not open the target conversation: {detail}',
  convErrorCreate: 'Could not create a new conversation: {detail}',
  convErrorLocked: 'The target composer is not editable right now (sending or read-only)',
  convErrorInsert: 'Could not insert the content into the target draft',
  convErrorOpen: 'Content was added, but the target conversation could not be opened: {detail}',
  convErrorUnexpected: 'Could not add to conversation: {detail}',
  convErrorImageRead: 'Could not read the image: {detail}',
  convErrorImageType: 'This image format cannot be added to a conversation: {detail}',
  convErrorImageSize: 'Image is too large ({size}); the limit is {limit}',
  convErrorImageCount: 'At most {count} images can be added at once',
  convErrorAttachmentUnsupported: 'This DSH version cannot attach images to a conversation',
  convFallbackImage: 'This DSH version cannot attach images directly; the image path was added as a reference instead',
} as const
