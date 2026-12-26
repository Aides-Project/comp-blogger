import assert from 'node:assert/strict'
import { test } from 'node:test'
import page from '../component/views/blogger.json' with { type: 'json' }
import connector from '../component/connector/blogger.json' with { type: 'json' }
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
