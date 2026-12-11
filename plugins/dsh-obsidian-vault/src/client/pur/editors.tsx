import type { JSX } from 'react'
/**
 * Element editors: text and code nodes, groups, connectors and note links. All
 * four render inside one {@link PurEditorFrame} with the same sections, field
 * rhythm and commit model, so switching between them never changes the layout.
 * @module dsh-obsidian-vault/client/pur/editors
 */
import { useState } from 'react'
import { displayRunValue, findElement } from '../../pur-kernel/index.ts'
import type { PurController, PurControllerEffect, PurLineStyle } from '../../pur-kernel/index.ts'
import type { Translate } from '../i18n.ts'
import { css } from '../ui/kit/index.ts'
import { BodyArea, ColorField, Field, FontSelect, numberValue, PurEditorFrame, Section } from './editor-frame.tsx'
import { applySnippet, snippetOf, suggestedSnippetTitle } from './snippet-apply.ts'
import type { SnippetDraft } from './snippet-apply.ts'
import type { CodeSnippetDto } from '../api.ts'

/** Props every Pur editor dialog receives. */
export interface PurEditorProps {
  /** The workspace translator. */
  readonly t: Translate
  /** The canvas controller. */
  readonly controller: PurController
  /** The element being edited. */
  readonly id: string
  /** Drain controller effects into the pane's sink. */
  readonly run: (effects: readonly PurControllerEffect[]) => void
  /** Close the dialog without further commits. */
  readonly onClose: () => void
  /** Saved snippets the editor can insert. */
  readonly snippets?: readonly CodeSnippetDto[]
  /** Store a snippet shaped from the current draft. */
  readonly onSaveSnippet?: (snippet: CodeSnippetDto) => Promise<boolean>
}

/** One editable pin row list; the draft commits as `{id, label}` pairs. */
function PinList(props: { caption: string; placeholder: string; pins: readonly { id: string; label: string }[]; onChange: (pins: { id: string; label: string }[]) => void }): JSX.Element {
  return (
    <div>
      <span className={css.fieldLabel}>{props.caption}</span>
      <div className={css.purCol}>
        {props.pins.map((pin, index) => (
          <div key={pin.id === '' ? `new-${index}` : pin.id} className={css.purRow}>
            <input
              className={css.input}
              placeholder={props.placeholder}
              value={pin.label}
              onChange={(event) => props.onChange(props.pins.map((other, i) => (i === index ? { ...other, label: event.target.value } : other)))}
            />
            <button type="button" className="ov-button" onClick={() => props.onChange(props.pins.filter((_, i) => i !== index))}>×</button>
          </div>
        ))}
        <button type="button" className="ov-button" onClick={() => props.onChange([...props.pins, { id: '', label: '' }])}>+</button>
      </div>
    </div>
  )
}

/**
 * The text / code-node editor. Both kinds share one form: a title, a body, the
 * typography row, and — for code nodes only — the pin lists and node deletion.
 * @param props - editor context.
 */
export function PurTextEditor(props: PurEditorProps): JSX.Element | null {
  const site = findElement(props.controller.state.elements, props.id)
  const element = site !== null && (site.element.type === 'text' || site.element.type === 'code-node') ? site.element : null
  const isCode = element?.type === 'code-node'
  const [title, setTitle] = useState(element?.title ?? '')
  const [body, setBody] = useState(element !== null && element.type === 'code-node' ? element.code ?? element.content : element?.content ?? '')
  const [color, setColor] = useState(element?.color ?? '#e0e0e0')
  const [fontSize, setFontSize] = useState(String(element?.fontSize ?? 14))
  const [fontFamily, setFontFamily] = useState(element?.fontFamily ?? 'sans-serif')
  const [inputs, setInputs] = useState(() => (element?.inputs ?? []).map((pin) => ({ id: pin.id, label: pin.label })))
  const [outputs, setOutputs] = useState(() => (element?.outputs ?? []).map((pin) => ({ id: pin.id, label: pin.label })))
  const [runValues, setRunValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {}
    if (element !== null && element.type === 'code-node') {
      for (const pin of element.outputs ?? []) initial[pin.label] = displayRunValue(element.values?.[pin.label])
    }
    return initial
  })
  const [snippetName, setSnippetName] = useState<string | null>(null)
  const [snippetFlash, setSnippetFlash] = useState<string | null>(null)
  if (element === null) return null
  const draft: SnippetDraft = { title, body, inputs, outputs }
  /** Insert one saved snippet into the draft. */
  const insertSnippet = (id: string): void => {
    const snippet = props.snippets?.find((entry) => entry.id === id)
    if (snippet === undefined) return
    const next = applySnippet(draft, snippet)
    setTitle(next.title)
    setBody(next.body)
    setInputs(next.inputs)
    setOutputs(next.outputs)
  }
  /** Save the current draft under the typed name. */
  const saveSnippet = (): void => {
    if (snippetName === null) return
    if (body.trim() === '') {
      setSnippetFlash(props.t('pur.snippetEmpty'))
      return
    }
    const saver = props.onSaveSnippet
    if (saver === undefined) return
    void saver(snippetOf(draft, snippetName, () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`)).then((ok) => {
      setSnippetFlash(ok ? props.t('pur.snippetSaved') : props.t('pur.snippetFailed'))
      if (ok) setSnippetName(null)
    }).catch(() => setSnippetFlash(props.t('pur.snippetFailed')))
  }
  const commit = (): void => {
    if (isCode) {
      props.run(props.controller.updateElement(props.id, { code: body }))
      props.run(props.controller.updateElement(props.id, { color, fontSize: numberValue(fontSize, 14), fontFamily }))
      props.run(props.controller.commitCodeNode(props.id, { title: title.trim(), inputs, outputs }))
      // Values typed here act as constants until the next run overwrites them.
      for (const pin of outputs) {
        const text = runValues[pin.label]
        if (text !== undefined) props.run(props.controller.setNodeValue(props.id, pin.label, text))
      }
    } else {
      props.run(props.controller.commitTextEdit(props.id, body, title.trim() === '' ? undefined : title.trim()))
      props.run(props.controller.updateElement(props.id, { color, fontSize: numberValue(fontSize, 14), fontFamily }))
      // A text card keeps its kind but may carry pins, so it can be wired without
      // being promoted to a code node.
      if (inputs.length > 0 || outputs.length > 0) props.run(props.controller.setPins(props.id, { inputs, outputs }))
    }
    props.onClose()
  }
  return (
    <PurEditorFrame
      wide
      title={isCode ? props.t('pur.edit') : element.title ?? props.t('pur.edit')}
      onCommit={commit}
      onDiscard={props.onClose}
      saveLabel={props.t('pur.save')}
      cancelLabel={props.t('pur.cancel')}
    >
      <Section title={props.t('pur.sectionContent')}>
        <Field label={props.t('pur.titleOptional')}>
          <input className={css.input} value={title} placeholder={props.t('pur.titleOptional')} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <BodyArea
          label={isCode === true ? props.t('pur.bodyCode') : props.t('pur.bodyText')}
          value={body}
          onChange={setBody}
          rows={isCode === true ? 10 : 6}
          code={isCode === true}
        />
      </Section>
      <Section title={props.t('pur.sectionStyle')} columns={3}>
        <Field label={props.t('pur.textColor')}>
          <ColorField value={color} onChange={setColor} />
        </Field>
        <Field label={props.t('pur.fontSize')}>
          <input className={css.input} type="number" min={8} max={100} value={fontSize} onChange={(event) => setFontSize(event.target.value)} />
        </Field>
        <Field label={props.t('pur.fontFamily')}>
          <FontSelect value={fontFamily} onChange={setFontFamily} />
        </Field>
      </Section>
      <Section title={props.t('pur.sectionSnippets')} columns={2}>
        <Field label={props.t('pur.insertSnippet')}>
          <select
            className={css.input}
            value=""
            onChange={(event) => {
              insertSnippet(event.target.value)
              event.target.value = ''
            }}
          >
            <option value="">{props.t('pur.insertSnippetHint')}</option>
            {(props.snippets ?? []).map((snippet) => (
              <option key={snippet.id} value={snippet.id}>{snippet.title}</option>
            ))}
          </select>
        </Field>
        <Field label={props.t('pur.saveSnippet')}>
          {snippetName === null ? (
            <button
              type="button"
              className="ov-button"
              style={{ width: '100%' }}
              onClick={() => setSnippetName(suggestedSnippetTitle(draft, element.title ?? props.t('pur.snippetTitle')))}
            >
              {props.t('pur.saveSnippet')}
            </button>
          ) : (
            <div className={css.purRow}>
              <input
                className={css.input}
                value={snippetName}
                placeholder={props.t('pur.snippetTitle')}
                onChange={(event) => setSnippetName(event.target.value)}
              />
              <button type="button" className="ov-button" onClick={saveSnippet}>{props.t('pur.save')}</button>
              <button type="button" className="ov-button" onClick={() => setSnippetName(null)}>×</button>
            </div>
          )}
        </Field>
        {snippetFlash === null ? null : <span className={css.fieldLabel}>{snippetFlash}</span>}
      </Section>
      {isCode === true && outputs.length > 0 ? (
        <Section title={props.t('pur.sectionRunValues')} columns={2}>
          {outputs.map((pin) => (
            <Field key={pin.label} label={pin.label}>
              <input
                className={css.input}
                placeholder={props.t('pur.runValueHint')}
                value={runValues[pin.label] ?? ''}
                onChange={(event) => setRunValues({ ...runValues, [pin.label]: event.target.value })}
              />
            </Field>
          ))}
        </Section>
      ) : null}
      {isCode === true && (element.history?.length ?? 0) > 0 ? (
        <Section title={props.t('pur.sectionRunHistory')} columns={1}>
          {element.history?.map((entry, index) => (
            <div key={`${entry.at}-${index}`} className={css.purRow}>
              <span className={`${css.fieldLabel} ${css.grow}`}>
                {entry.ok ? '✓' : '✗'} {entry.ms}ms · {Object.entries(entry.values).map(([key, value]) => `${key}=${displayRunValue(value)}`).join(' · ') || '—'}
              </span>
              <button
                type="button"
                className="ov-button"
                onClick={() => {
                  const next: Record<string, string> = { ...runValues }
                  for (const [key, value] of Object.entries(entry.values)) next[key] = displayRunValue(value)
                  setRunValues(next)
                }}
              >
                {props.t('pur.loadHistoryEntry')}
              </button>
            </div>
          ))}
        </Section>
      ) : null}
      <Section title={props.t('pur.sectionPins')} columns={2}>
        <PinList caption={props.t('pur.inputsTitle')} placeholder={props.t('pur.pinLabelPlaceholder')} pins={inputs} onChange={setInputs} />
        <PinList caption={props.t('pur.outputsTitle')} placeholder={props.t('pur.pinLabelPlaceholder')} pins={outputs} onChange={setOutputs} />
        {isCode === false ? (
          <button
            type="button"
            className={`${css.button} ${css.purSpan}`}
            onClick={() => {
              // The draft becomes the node: text written here is the node's code, and
              // the pins above are what the card will show.
              props.run(props.controller.convertTextToCode(props.id, { title, code: body, inputs, outputs }))
              props.onClose()
            }}
          >
            {props.t('pur.convertToCode')}
          </button>
        ) : null}
      </Section>
      {isCode === true ? (
        <button
          type="button"
          className={`${css.button} ${css.buttonDanger} ${css.purStart}`}
          onClick={() => {
            props.run(props.controller.deleteElement(props.id))
            props.onClose()
          }}
        >
          {props.t('pur.deleteNode')}
        </button>
      ) : null}
    </PurEditorFrame>
  )
}

/**
 * The group editor: label text, label colour and frame colour.
 * @param props - editor context.
 */
export function PurGroupEditor(props: PurEditorProps): JSX.Element | null {
  const site = findElement(props.controller.state.elements, props.id)
  const element = site !== null && site.element.type === 'group' ? site.element : null
  const [name, setName] = useState(element?.content ?? '')
  const [color, setColor] = useState(element?.color ?? '#e0e0e0')
  const [border, setBorder] = useState(element?.borderColor ?? '#969ab4')
  const [collapsed, setCollapsed] = useState(element?.collapsed === true)
  if (element === null) return null
  const commit = (): void => {
    props.run(props.controller.updateElement(props.id, { content: name.trim(), color, borderColor: border, collapsed }))
    props.onClose()
  }
  return (
    <PurEditorFrame title={props.t('pur.editLabel')} onCommit={commit} onDiscard={props.onClose} saveLabel={props.t('pur.save')} cancelLabel={props.t('pur.cancel')}>
      <Section title={props.t('pur.sectionContent')}>
        <Field label={props.t('pur.groupNamePlaceholder')}>
          <input className={css.input} value={name} placeholder={props.t('pur.groupNamePlaceholder')} onChange={(event) => setName(event.target.value)} />
        </Field>
        <label className={css.purRow}>
          <input type="checkbox" checked={collapsed} onChange={(event) => setCollapsed(event.target.checked)} />
          <span>{props.t('pur.collapseGroup')}</span>
        </label>
      </Section>
      <Section title={props.t('pur.sectionStyle')} columns={2}>
        <Field label={props.t('pur.textColor')}>
          <ColorField value={color} onChange={setColor} />
        </Field>
        <Field label={props.t('pur.bgColor')}>
          <ColorField value={border} onChange={setBorder} />
        </Field>
      </Section>
    </PurEditorFrame>
  )
}

/**
 * The line editor: label text plus stroke colour, routing and arrowhead.
 * @param props - editor context.
 */
export function PurLineEditor(props: PurEditorProps): JSX.Element | null {
  const site = findElement(props.controller.state.elements, props.id)
  const element = site !== null && site.element.type === 'line' ? site.element : null
  const [body, setBody] = useState(element?.content ?? '')
  const [color, setColor] = useState(element?.textColor ?? element?.color ?? '#e0e0e0')
  const [fontSize, setFontSize] = useState(String(element?.fontSize ?? 12))
  const [fontFamily, setFontFamily] = useState(element?.fontFamily ?? 'sans-serif')
  const [style, setStyle] = useState<PurLineStyle>(element?.style ?? 'curve')
  const [arrow, setArrow] = useState(element?.arrow !== false)
  if (element === null) return null
  const commit = (): void => {
    props.run(props.controller.updateElement(props.id, { content: body.trim(), color, textColor: color, fontSize: numberValue(fontSize, 12), fontFamily, style, arrow }))
    props.onClose()
  }
  return (
    <PurEditorFrame title={props.t('pur.editLine')} onCommit={commit} onDiscard={props.onClose} saveLabel={props.t('pur.save')} cancelLabel={props.t('pur.cancel')}>
      <Section title={props.t('pur.sectionContent')}>
        <BodyArea label={props.t('pur.lineLabel')} value={body} onChange={setBody} rows={3} code={false} />
      </Section>
      <Section title={props.t('pur.sectionStyle')} columns={3}>
        <Field label={props.t('pur.textColor')}>
          <ColorField value={color} onChange={setColor} />
        </Field>
        <Field label={props.t('pur.fontSize')}>
          <input className={css.input} type="number" min={8} max={40} value={fontSize} onChange={(event) => setFontSize(event.target.value)} />
        </Field>
        <Field label={props.t('pur.fontFamily')}>
          <FontSelect value={fontFamily} onChange={setFontFamily} />
        </Field>
      </Section>
      <Section title={props.t('pur.sectionLine')}>
        {element.from !== '' || element.to !== '' ? (
          <button
            type="button"
            className={`${css.button} ${css.purSpan}`}
            onClick={() => {
              props.run(props.controller.disconnectLine(props.id))
              props.onClose()
            }}
          >
            {props.t('pur.disconnectLine')}
          </button>
        ) : null}
        <Field label={props.t('pur.lineStyle')}>
          <select className={css.input} value={style} onChange={(event) => setStyle(event.target.value as PurLineStyle)}>
            <option value="curve">{props.t('pur.lineStyleCurve')}</option>
            <option value="straight">{props.t('pur.lineStyleStraight')}</option>
            <option value="rect">{props.t('pur.lineStyleRect')}</option>
          </select>
        </Field>
        <label className={css.purCheck}>
          <input type="checkbox" checked={arrow} onChange={(event) => setArrow(event.target.checked)} />
          <span className={css.fieldLabel}>{props.t('pur.lineArrow')}</span>
        </label>
      </Section>
    </PurEditorFrame>
  )
}

/**
 * The note-link editor: secondary note text, its typography, the card colour
 * and the link target.
 * @param props - editor context.
 */
export function PurNoteLinkEditor(props: PurEditorProps): JSX.Element | null {
  const site = findElement(props.controller.state.elements, props.id)
  const element = site !== null && site.element.type === 'note-link' ? site.element : null
  const [note, setNote] = useState(element?.note ?? '')
  const [link, setLink] = useState(element?.link ?? '')
  const [fontSize, setFontSize] = useState(String(element?.noteFontSize ?? 12))
  const [fontFamily, setFontFamily] = useState(element?.noteFontFamily ?? 'sans-serif')
  const [cardColor, setCardColor] = useState(element?.cardColor ?? '#8a7ec8')
  if (element === null) return null
  const commit = (): void => {
    props.run(props.controller.updateElement(props.id, { note: note.trim(), link: link.trim(), noteFontSize: numberValue(fontSize, 12), noteFontFamily: fontFamily, cardColor }))
    props.onClose()
  }
  return (
    <PurEditorFrame title={props.t('pur.edit')} onCommit={commit} onDiscard={props.onClose} saveLabel={props.t('pur.save')} cancelLabel={props.t('pur.cancel')}>
      <Section title={props.t('pur.sectionContent')}>
        <Field label={props.t('pur.linkNote')}>
          <input className={css.input} value={link} onChange={(event) => setLink(event.target.value)} />
        </Field>
        <BodyArea label={props.t('pur.noteText')} value={note} onChange={setNote} rows={3} code={false} />
      </Section>
      <Section title={props.t('pur.sectionStyle')} columns={3}>
        <Field label={props.t('pur.noteFontSize')}>
          <input className={css.input} type="number" min={8} max={40} value={fontSize} onChange={(event) => setFontSize(event.target.value)} />
        </Field>
        <Field label={props.t('pur.noteFontFamily')}>
          <FontSelect value={fontFamily} onChange={setFontFamily} />
        </Field>
        <Field label={props.t('pur.bgColor')}>
          <ColorField value={cardColor} onChange={setCardColor} />
        </Field>
      </Section>
    </PurEditorFrame>
  )
}
