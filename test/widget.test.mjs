import test from 'node:test'
import assert from 'node:assert/strict'
import manifest from '../component/component.json' with { type: 'json' }
import page from '../component/widgets/blogger.json' with { type: 'json' }
import connector from '../component/connectors/blogger.json' with { type: 'json' }
import en from '../component/locales/en.json' with { type: 'json' }
import zh from '../component/locales/zh-Hans.json' with { type: 'json' }
import cases from './fixtures/contracts.json' with { type: 'json' }

const widget = manifest.widgets.find(item => item.id === 'blogger')
const queue = connector.operations.find(op => op.id === 'queue')
const vectors = cases.filter(row => row.caller === 'widget')
const children = nodes => nodes.flatMap(node => [node, ...children(node.children ?? [])])
const controls = children(page.layout)
const displays = controls.filter(node => node.source)
const keys = ['asOf', 'drafts', 'resource', 'scheduled', 'source', 'status']

test('Bind a single authorized blog ID and link to Blogger posts without a default account', () => {
  assert.equal(widget.entry, 'widgets/blogger.json')
  assert.deepEqual(widget.requires, ['connector:blogger'])
  assert.equal(page.presentationVersion, 4)
  assert.equal(page.target, 'blogger')
  const view = manifest.views.find(item => item.id === page.target)
  assert.deepEqual(view.requires, widget.requires)
  assert.deepEqual(page.state, {})
  const {title, description, ...resource} = page.configuration.properties.resource
  assert.ok(title && description)
  assert.deepEqual(resource, queue.input.properties.resource)
  assert.deepEqual(Object.keys(page.configuration.properties), ['resource'])
  assert.deepEqual(page.configuration.required, ['resource'])
  assert.equal(page.configuration.additionalProperties, false)
  assert.deepEqual(queue.resources, ['blog'])
  assert.equal(queue.connection, 'blogger')
})

test('One queue source with no polling, mutation, Chat or alternate data path', () => {
  assert.deepEqual(page.dataSources, [{
    id: 'queue', operation: 'queue', name: '@l10n:tile.queue', input: {resource: '$state.resource'}
  }])
  assert.deepEqual(page.actions, [])
  for (const key of ['refresh', 'chat', 'navigation']) assert.ok(!(key in page))
  for (const node of controls) {
    assert.ok(['row', 'stat', 'text'].includes(node.type))
    for (const key of ['action', 'arguments', 'target', 'asset']) assert.ok(!(key in node))
  }
  assert.deepEqual(connector.operations.filter(op => op.availability.includes('widget')), [queue])
  assert.deepEqual(queue.availability, ['view', 'widget'])
  assert.equal(queue.execution.profile.id, 'blogger')
  assert.equal(queue.execution.action, 'read')
  for (const op of connector.operations) {
    const expected = op === queue ? 'accept' : 'deny'
    assert.ok(vectors.some(v => v.operation === op.id && v.expect === expected))
  }
})

test('Project only six required scalars, including true zeroes and a partial lower bound', () => {
  assert.equal(queue.output.additionalProperties, false)
  assert.deepEqual(queue.output.required.slice().sort(), keys)
  assert.deepEqual(Object.keys(queue.output.properties).sort(), keys)
  assert.deepEqual(displays.flatMap(node => node.fields).sort(), keys)
  for (const node of displays) {
    assert.equal(node.source, 'queue')
    assert.equal(node.fields.length, 1)
    assert.deepEqual(Object.keys(node.columns), node.fields)
    const [field] = node.fields
    const column = node.columns[field]
    if (['drafts', 'scheduled'].includes(field)) {
      assert.equal(node.type, 'stat')
      assert.equal(node.title, column.label)
      assert.equal(column.format, 'decimal')
      assert.equal(column.scale, 0)
    } else if (field === 'asOf') {
      assert.equal(column.format, 'dateTime')
      assert.equal(column.timeZone, 'local')
    } else assert.equal(column.format ?? 'text', 'text')
  }
  const rows = vectors.filter(v => v.expect === 'accept' && v.output)
  for (const {input, output} of rows) {
    const displayed = Object.fromEntries(displays.map(({fields:[key]}) => [key, output[key]]))
    assert.deepEqual(displayed, output)
    assert.equal(displayed.resource, input.resource)
    assert.equal(displayed.source, 'blogger')
    assert.ok(Number.isFinite(Date.parse(displayed.asOf)))
  }
  assert.ok(rows.some(({output:o}) => o.status === 'partial' && o.drafts === 200 && o.scheduled === 1))
  assert.ok(rows.some(({output:o}) => o.status === 'ok' && o.drafts === 0 && o.scheduled === 0))
  const denied = vectors.filter(v => v.operation === 'queue' && v.expect === 'deny')
  assert.ok(denied.some(v => v.output?.items?.length))
  assert.ok(denied.some(v => v.output?.body))
  assert.ok(denied.some(v => v.output?.drafts > 200))
})

test('Both languages explain partial counts, approval scope and recovery after expiry or disconnection', () => {
  const references = new Set([...JSON.stringify(page).matchAll(/@l10n:([\w.-]+)/g)].map(m => m[1]))
  assert.equal(en['widget.blogger.name'], widget.name)
  assert.ok(controls.some(node => node.text === '@l10n:tile.legend'))
  for (const key of references) {
    assert.ok(en[key]?.trim(), key)
    assert.match(zh[key], /\p{Script=Han}/u, key)
  }
  for (const [locale, bound, approval, offline, device] of [
    [en, /minimum|lower bound/i, /approval/i, /offline/i, /this device/i],
    [zh, /下限|至少/, /审批/, /离线/, /本机/]
  ]) {
    const legend = locale['tile.legend']
    assert.match(legend, /partial/i)
    assert.match(legend, bound)
    assert.match(legend, approval)
    for (const message of [page.emptyState, page.errorState]) {
      const text = locale[message.slice('@l10n:'.length)]
      assert.match(text, device)
      assert.match(text, /5/)
      assert.ok(text.includes(locale['view.blogger.name']))
    }
    assert.match(locale['tile.error'], offline)
  }
})

test('The three gallery sizes show only localized sample counts and check time', () => {
  assert.equal(page.size, 'medium')
  const {version, variants, sample} = page.widgetPresentation
  assert.equal(version, 1)
  assert.deepEqual(variants, {small: {maxRows: 1}, medium: {maxRows: 3}, large: {maxRows: 6}})
  assert.deepEqual(sample, {rows: ['drafts', 'scheduled', 'asOf'].map(field => ({
    title: '@l10n:tile.' + field,
    value: '@l10n:tile.sample.' + field
  }))})
  for (const [locale, expected] of [[en, ['7 posts', '2 posts', '10:15 AM']], [zh, ['7 篇', '2 篇', '上午 10:15']]]) {
    const values = sample.rows.map(row => locale[row.value.slice('@l10n:'.length)])
    assert.deepEqual(values, expected)
  }
  for (const [i, field] of ['drafts', 'scheduled', 'asOf'].entries()) {
    const display = displays.find(node => node.fields.includes(field))
    assert.equal(sample.rows[i].title, display.columns[field].label)
  }
  assert.doesNotMatch(JSON.stringify(page.layout), /tile\.sample\./)
})
