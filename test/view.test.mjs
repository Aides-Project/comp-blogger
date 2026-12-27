import assert from 'node:assert/strict'
import { test } from 'node:test'
import page from '../component/views/blogger.json' with { type: 'json' }
import connector from '../component/connectors/blogger.json' with { type: 'json' }
import fixtures from './fixtures/contracts.json' with { type: 'json' }

const flatten = nodes => nodes.flatMap(node => [node, ...flatten(node.children ?? [])])
const nodes = flatten(page.layout)
const actions = Object.fromEntries(page.actions.map(action => [action.id, action]))
const results = Object.fromEntries(nodes.filter(node => node.type === 'result').map(node => [node.action, node]))
const controls = Object.fromEntries(nodes.filter(node => node.id).map(node => [node.id, node]))
const reads = ['blogs', 'posts', 'queue', 'detail']
const writes = { create: 'DRAFT', edit: 'DRAFT', publish: 'LIVE', schedule: 'SCHEDULED' }
const samples = id => fixtures.filter(x => x.operation === id && x.expect === 'accept' && x.caller === 'view' && x.output)

function parameters(id, values) {
  const state = { ...page.state, ...values }
  return Object.fromEntries(Object.entries(actions[id].input).map(([key, path]) => [key, state[path.slice(7)]]))
}

function rows({ operation, output }) {
  const { itemsKey, fields } = results[operation]
  const entries = itemsKey ? output[itemsKey] : [output]
  return entries.map(item => Object.fromEntries(fields.filter(field => field in item).map(field => [field, item[field]])))
}

test('Only four manual reads are reachable from the layout, including Return shortcuts', () => {
  assert.equal(page.presentationVersion, 4)
  assert.deepEqual(Object.keys(page).sort(), ['accessibility','actions','emptyState','errorState','layout','presentationVersion','state','title'])
  assert.deepEqual(nodes.filter(x => x.type === 'button').map(x => x.action), reads)
  assert.deepEqual(nodes.filter(x => x.id).map(x => x.id), ['resource','state','label','page','id'])
  for (const node of nodes) {
    assert.ok(['form','binding','input','picker','text','button','result'].includes(node.type))
    for (const key of ['createAction','reference','source','initialField','target','arguments','documents','visibleWhen']) {
      assert.ok(!(key in node), key)
    }
    if (node.action && node.type !== 'result') assert.ok(reads.includes(node.action), node.action)
  }
  for (const key of ['resource','id']) {
    assert.equal(controls[key].type, 'input')
    assert.equal(controls[key].required, true)
    assert.equal(page.state[key], '')
  }
  assert.equal(controls.id.action, 'detail')
  assert.equal(controls.label.action, 'posts')
})

test('Discovery and selection keep equal names, large IDs and account-specific domains distinct', () => {
  const [a, b] = rows(samples('blogs').find(s => s.output.items.length === 2))
  assert.equal(a.title, b.title)
  assert.ok(a.resource && b.resource && a.resource !== b.resource)
  assert.ok(a.domain && b.domain && a.domain !== b.domain)
  assert.deepEqual(actions.blogs.input, {})
  for (const resource of [a.resource, b.resource, '99999999999999999999']) {
    const id = '9007199254740993'
    const values = { resource, id, body: 'Local only', version: 'old', domain: a.domain, label: '短文' }
    assert.deepEqual(parameters('blogs', values), {})
    assert.deepEqual(parameters('queue', values), { resource })
    assert.deepEqual(parameters('detail', values), { resource, id })
    assert.deepEqual(parameters('posts', values), { resource, state: 'DRAFT', label: '短文', page: '1' })
  }
})

test('Post filters pass literal states and string page numbers independent of localized labels', () => {
  const { state, page: number } = controls
  assert.equal(state.type, 'picker')
  assert.equal(number.type, 'picker')
  assert.ok(state.required && number.required)
  assert.deepEqual(state.options, ['DRAFT','SCHEDULED','LIVE'])
  assert.deepEqual(state.optionLabels, ['@l10n:page.draftOption','@l10n:page.scheduledOption','@l10n:page.liveOption'])
  assert.deepEqual(number.options, Array.from({ length: 10 }, (_, i) => String(i + 1)))
  for (const status of state.options) {
    for (const index of number.options) {
      const values = { resource: '14', state: status, page: index, label: '' }
      assert.deepEqual(parameters('posts', values), values)
    }
  }
  for (const id of ['blogs','posts']) assert.deepEqual(rows(samples(id).find(s => s.output.status === 'empty')), [])
  const partial = samples('posts').find(s => s.output.status === 'partial')
  assert.equal(parameters('posts', partial.input).page, '10')
  assert.ok(rows(partial).length > 0)
})

test('Nine native actions map every parameter to its own state key and results to declared columns', () => {
  const ids = [...reads, 'compare', ...Object.keys(writes)]
  assert.deepEqual(page.actions.map(a => a.id), ids)
  assert.deepEqual(nodes.filter(n => n.type === 'result').map(n => n.action).sort(), [...ids].sort())
  const keys = new Set()
  for (const id of ids) {
    const op = connector.operations.find(op => op.id === id)
    assert.ok(op.availability.includes('view'))
    const expected = Object.keys(op.input.properties).map(key => {
      keys.add(key)
      return [key, '$state.' + key]
    })
    assert.equal(actions[id].operation, id)
    assert.deepEqual(actions[id].input, Object.fromEntries(expected))
    const result = results[id]
    assert.equal(result.itemsKey, id === 'queue' ? undefined : 'items')
    const { properties } = op.output
    const schema = id === 'queue' ? properties : properties.items.items.properties
    assert.deepEqual(Object.keys(result.columns), result.fields)
    for (const key of result.fields) {
      assert.ok(Object.hasOwn(schema, key), id + '.' + key)
      assert.match(result.columns[key].label, /^@l10n:page\./)
      if (['asOf','updated','published'].includes(key)) {
        assert.equal(result.columns[key].format, 'dateTime')
        assert.equal(result.columns[key].timeZone, 'local')
      }
    }
    assert.equal(result.fields.includes('body'), id === 'detail')
    assert.equal(result.fields.includes('link'), ['posts','detail'].includes(id))
  }
  assert.deepEqual(page.state, Object.fromEntries([...keys].map(key =>
    [key, key === 'state' ? 'DRAFT' : key === 'page' ? '1' : ''])))
})

test('Queue shows header counts including zero and partial lower bounds without an empty collection', () => {
  const counts = fixtures.filter(x => x.operation === 'queue' && x.expect === 'accept' && x.output)
  for (const f of counts) {
    const { resource, drafts, scheduled, status, asOf } = f.output
    assert.equal(f.output.items, undefined)
    assert.deepEqual(rows(f), [{ resource, drafts, scheduled, status, asOf }])
  }
  assert.ok(counts.some(x => x.output.drafts === 0 && x.output.scheduled === 0))
  assert.ok(counts.some(x => x.output.drafts === 200 && x.output.status === 'partial'))
  for (const key of ['drafts','scheduled']) assert.equal(results.queue.columns[key].format, 'decimal')
})

test('Only details expose body text, and remote markup never populates an input or link', () => {
  const rich = samples('compare').find(x => x.output.items[0]?.body.startsWith('<script>'))
  const detail = { operation: 'detail', output: rich.output }
  const [row] = rows(detail)
  assert.equal(row.body, rich.output.items[0].body)
  assert.equal(row.editable, false)
  assert.equal(results.detail.columns.body.format ?? 'text', 'text')
  assert.deepEqual(parameters('compare', { resource: rich.input.resource, id: row.id }),
    { resource: rich.input.resource, id: row.id, body: '', title: '', labels: '' })
  assert.equal(rows(rich)[0].body, undefined)
  const live = samples('posts').find(x => x.input.state === 'LIVE')
  assert.equal(rows(live)[0].link, live.output.items[0].link)
  assert.equal(rows(live)[0].body, undefined)
})

test('Readbacks preserve exact post, author and time while excluding draft sources and preview tokens', () => {
  for (const [id, status] of Object.entries(writes)) {
    const sample = samples(id)[0]
    const { input, output } = sample
    assert.deepEqual(parameters(id, { ...input, label: 'filter', state: 'DRAFT', page: '1' }), input)
    const [row] = rows(sample)
    assert.equal(row.id, output.items[0].id)
    assert.equal(row.author, input.author)
    assert.equal(row.state, status)
    assert.equal(row.updated, output.items[0].updated)
    for (const field of ['version','preview','body','link']) assert.ok(!(field in row))
    if (id === 'schedule') assert.equal(Date.parse(row.published), Date.parse(input.when))
    if (id === 'publish') assert.ok(results.publish.fields.includes('published'))
  }
})

test('English and Simplified Chinese references cover labels, buttons, recovery and picker choices', () => {
  const refs = [page.title, page.errorState, page.emptyState, page.accessibility,
    ...page.actions.map(a => a.name),
    ...nodes.flatMap(n => [n.title, n.text, ...(n.optionLabels || []),
      ...Object.values(n.columns || {}).map(c => c.label)].filter(Boolean))]
  for (const ref of refs) assert.match(ref, /^@l10n:(view\.blogger\.name|page\.[A-Za-z]+)$/)
  assert.equal(page.title, '@l10n:view.blogger.name')
  for (const button of nodes.filter(n => n.type === 'button')) assert.equal(button.title, actions[button.action].name)
})
