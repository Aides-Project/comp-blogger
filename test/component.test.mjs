import { test } from 'node:test'
import assert from 'node:assert/strict'
import manifest from '../component/component.json' with { type: 'json' }
import connector from '../component/connectors/blogger.json' with { type: 'json' }
import cases from './fixtures/contracts.json' with { type: 'json' }

const operations = Object.fromEntries(connector.operations.map(op => [op.id, op]))
const reads = ['blogs','posts','queue','detail','compare']
const writes = {create:'DRAFT', edit:'DRAFT', publish:'LIVE', schedule:'SCHEDULED'}
const outputs = id => cases.filter(row => row.operation === id && row.output && row.expect === 'accept')

test('Blogger has one dedicated service, no shared Google login or storage', () => {
  assert.equal(manifest.id, 'blogger')
  assert.equal(manifest.version, '1.0.0')
  assert.equal(manifest.minAidesVersion, '0.8.6')
  assert.deepEqual(manifest.connectors, [{id:'blogger',name:'Blogger',entry:'connectors/blogger.json'}])
  assert.deepEqual(connector.connections, [{id:'blogger',origin:'https://www.googleapis.com'}])
  assert.deepEqual(connector.resources, [{id:'blog',type:'resource'}])
  assert.equal(connector.datasets, undefined)
  assert.deepEqual(Object.keys(operations), [...reads,...Object.keys(writes)])
  for (const op of connector.operations) {
    const action = reads.includes(op.id) ? 'read' : op.id === 'create' ? 'create' : 'update'
    assert.deepEqual(op.execution, {adapter:'host',version:1,capability:'service',action,profile:{id:'blogger'}})
    assert.deepEqual(op.effects, [action,'outbound'])
    assert.deepEqual(op.availability, op.id === 'queue' ? ['view','widget'] : ['view'])
    assert.equal(op.connection, 'blogger')
    if (op.id === 'blogs') {
      assert.deepEqual(op.input.properties,{})
      assert.deepEqual(op.resources ?? [],[])
    } else {
      assert.deepEqual(op.resources,['blog'])
      assert.ok(op.input.required.includes('resource'))
      assert.equal(op.input.properties.resource.format,'resource')
    }
    assert.ok(Object.values(op.input.properties).every(field => field.type === 'string'))
    for (const spec of [op.input,op.output]) assert.equal(spec.additionalProperties,false)
    if (op.id !== 'queue') assert.equal(op.output.properties.items.items.additionalProperties,false)
    assert.deepEqual(op.output.properties.source.enum,['blogger'])
  }
})

test('Contract vectors exercise each caller, missing inputs, hidden fields and URL overrides', () => {
  for (const op of connector.operations) {
    const rows = cases.filter(row => row.operation === op.id && row.connector === 'blogger')
    for (const caller of ['view','agent','automation','widget']) {
      const expect = op.availability.includes(caller) ? 'accept' : 'deny'
      assert.ok(rows.some(row => row.caller === caller && row.expect === expect), op.id + ' ' + caller)
    }
    const denied = rows.filter(row => row.caller === 'view' && row.expect === 'deny')
    assert.ok(denied.some(row => row.input.url))
    assert.ok(denied.some(row => row.output?.credential))
    for (const key of op.input.required) assert.ok(denied.some(row => !(key in row.input)), key)
    assert.ok(outputs(op.id).length)
  }
})

test('Disambiguate same-name blogs and keep bodies out of paginated reads', () => {
  const [a,b] = outputs('blogs').find(v => v.output.items.length === 2).output.items
  assert.equal(a.title,b.title)
  assert.notEqual(a.resource,b.resource)
  assert.notEqual(a.domain,b.domain)
  const list = operations.posts
  assert.deepEqual(list.input.properties.state.enum,['DRAFT','LIVE','SCHEDULED'])
  assert.equal(list.output.properties.items.maxItems,20)
  assert.ok(!('body' in list.output.properties.items.items.properties))
  assert.deepEqual(new Set(outputs('posts').map(v => v.output.status)),new Set(['ok','empty','partial']))
  assert.ok(outputs('posts').some(v => v.input.page === '10' && v.output.status === 'partial'))
})

test('Widget receives only queue counts, selection and freshness, including a partial lower bound', () => {
  const {properties} = operations.queue.output
  assert.deepEqual(Object.keys(properties).sort(),['asOf','drafts','resource','scheduled','source','status'])
  // The renderer prefers an items array over the top-level counts, even if empty.
  assert.ok(outputs('queue').every(row => !('items' in row.output)))
  assert.ok(cases.some(v => v.operation === 'queue' && v.output?.items?.length === 0 && v.expect === 'deny'))
  const rows = outputs('queue').filter(v => v.caller === 'widget')
  assert.ok(rows.some(v => v.output.status === 'partial' && v.output.drafts === 200))
  assert.ok(rows.some(v => v.output.drafts === 0 && v.output.scheduled === 0))
  assert.ok(cases.some(v => v.caller === 'widget' && v.output?.body && v.expect === 'deny'))
})

test('Each write binds a distinct comparison, exact draft and blog to one verified post', () => {
  const previews = outputs('compare')
  const versions = new Set()
  for (const [id,state] of Object.entries(writes)) {
    const op = operations[id]
    const {input,output} = outputs(id)[0]
    const preview = previews.find(v => v.output.version === input.version)
    assert.ok(preview)
    versions.add(input.version)
    for (const key of ['resource','author','domain','version']) {
      assert.ok(op.input.required.includes(key))
      assert.equal(input[key],preview.output[key])
      if (key !== 'version') assert.equal(input[key],output[key])
    }
    for (const key of ['id','title','body','labels']) assert.equal(input[key],preview.input[key])
    assert.equal(preview.output.preview,[input.title,input.body,input.labels].join('\n\n'))
    const shape = op.output.properties.items
    assert.equal(shape.minItems,1)
    assert.equal(shape.maxItems,1)
    assert.deepEqual(shape.items.properties.state.enum,[state])
    const [post] = output.items
    assert.equal(post.state,state)
    assert.equal(post.author,input.author)
    assert.equal(post.title,input.title)
    assert.equal(post.body,input.body)
    assert.equal(post.labels,input.labels.replaceAll(', ',','))
    if (id === 'create') assert.deepEqual(preview.output.items,[])
    else assert.equal(post.id,input.id)
    if (state !== 'DRAFT') {
      assert.equal(preview.output.different,false)
      assert.deepEqual(op.input.properties.audience.enum,['public'])
      assert.ok(op.input.required.includes('zone'))
      assert.equal(post.editable,false)
    }
  }
  assert.equal(versions.size,4)
})

test('Compare preserves both edits, withholds version for rich HTML and separates scheduled from live', () => {
  const remote = outputs('create')[0].output.items[0]
  const diff = outputs('compare').find(v => v.output.different && v.output.version && v.input.id)
  assert.deepEqual(diff.output.items[0],remote)
  assert.notEqual(diff.input.body,remote.body)
  const rich = outputs('compare').find(v => v.output.items[0]?.body.startsWith('<script>'))
  assert.equal(rich.output.items[0].editable,false)
  assert.equal(rich.output.version,undefined)
  const timed = outputs('schedule')[0]
  assert.equal(Date.parse(timed.input.when),Date.parse(timed.output.items[0].published))
  assert.ok(operations.schedule.output.properties.items.items.required.includes('published'))
  assert.equal(timed.output.items[0].link,undefined)
  const live = outputs('publish')[0].output
  assert.equal(new URL(live.items[0].link).hostname,live.domain)
})
