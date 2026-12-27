// Explicit integration test for an unsigned local ZIP and a disposable debug workspace.
// No connection credentials, browser flow, models, Blogger requests or existing user profile.
import assert from 'node:assert/strict'
import cases from './fixtures/contracts.json' with { type: 'json' }
import { spawn, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const { AIDES_COMPONENT_CLI: cli, AIDES_DEBUG_SERVER: server } = process.env
const zip = process.argv[2]
assert(zip && isAbsolute(cli) && isAbsolute(server))
const { manageRequest, checkInstallation, planWidgetPlacement, checkWidgetPlacement } =
  await import(new URL('./lib/isolated.mts', pathToFileURL(cli)))
const run = (...args) => JSON.parse(execFileSync(process.execPath, [cli, ...args]))
assert.equal(run('verify', zip, zip + '.sha256').ok, true)
const { manifest, hostRequirements } = run('inspect', zip)
assert.equal(manifest.id, 'blogger')
for (const kind of ['views','widgets','skills']) assert.deepEqual(manifest[kind]?.map(item => item.id), ['blogger'])
assert.deepEqual(hostRequirements, { service: 1, ecosystemServices: 2, serviceGroups: 1, widgetPresentation: 1 })
const readPage = item => JSON.parse(readFileSync(new URL('../component/' + item.entry, import.meta.url)))
const { widgetPresentation, ...liveWidget } = readPage(manifest.widgets[0])
assert.equal(widgetPresentation.version, 1)

const listener = createServer().listen(0, '127.0.0.1')
await once(listener, 'listening')
const port = listener.address().port
listener.close()
await once(listener, 'close')
const home = realpathSync(mkdtempSync(join(tmpdir(), 'blogger-check-')))
const data = join(home, 'workspace')
const env = {
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: home, TMPDIR: home,
  AIDES_DATA_DIR: data, AIDES_TEST_COMPONENT_ROOT: data, AIDES_MODEL_CACHE_DIR: join(home, 'models'),
  AIDES_HOST: '127.0.0.1', AIDES_PORT: String(port)
}
const child = spawn(server, ['serve'], { cwd: home, env, stdio: 'ignore' })
const stopped = once(child, 'exit').catch(() => {})
const interrupt = () => child.kill('SIGTERM')
process.once('SIGINT', interrupt)
process.once('SIGTERM', interrupt)
let token
async function call(route, body, denied = false) {
  const reply = await fetch('http://127.0.0.1:' + port + '/api/v1/' + route, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  })
  const context = [route, body?.action, reply.status].join(' ')
  if (denied) {
    assert.ok([400, 403, 409, 422].includes(reply.status), context)
    return reply.status
  }
  assert.ok(reply.ok, context)
  return reply.json()
}

try {
  for (let i = 0; ; i++) {
    assert(i < 100 && child.pid && child.exitCode === null && child.signalCode === null)
    if (await call('health').then(v => v.status === 'ok', () => false)) break
    await delay(100)
  }
  const code = execFileSync(server, ['invite'], { env, cwd: home, encoding: 'utf8' }).trim()
  token = (await call('pair', { name: 'Blogger offline test', code })).token
  assert(token)
  const area = randomUUID().toUpperCase()
  await call('areas', { name: 'Synthetic blog', icon: 'book', id: area })
  const api = (action, fields, denied) =>
    call('components/manage', manageRequest(action, fields, hostRequirements), denied)
  const catalog = () => api('catalog', { area, localeCapability: 3 })
  const change = async (action, fields, denied) => api(action, { revision: (await catalog()).revision, ...fields }, denied)
  const initial = await catalog()
  const { workspaceID } = initial
  assert.equal(initial.installations.length, 0)
  const install = manageRequest('install', { revision: initial.revision, zip: readFileSync(zip).toString('base64') }, hostRequirements)
  const legacy = structuredClone(install)
  delete legacy.hostCapabilities.serviceGroups
  const incompatible = await call('components/manage', legacy, true)
  assert.equal((await catalog()).installations.length, 0)
  const { installation, generation } = await call('components/manage', install)
  checkInstallation(await catalog(), hostRequirements, installation, generation)
  const membership = { area, installation, generation, workspaceID }
  await change('join', membership)
  const entry = 'blogger'
  const [installed] = (await catalog()).installations
  // Templates are available before any binding and contain no live page or account fields.
  assert.deepEqual(installed.widgetTemplates, { [entry]: { size: liveWidget.size, widgetPresentation } })
  const oldQuery = structuredClone(manageRequest('catalog', { area, localeCapability: 3 }, hostRequirements))
  delete oldQuery.hostCapabilities.widgetPresentation
  const [oldClient] = (await call('components/manage', oldQuery)).installations
  assert.equal(oldClient.widgetTemplates, undefined)
  assert.equal(oldClient.hostRequirements.widgetPresentation, undefined)
  assert.equal(oldClient.upgradeClient, false)
  const operations = ['blogs','posts','queue','detail','compare','create','edit','publish','schedule']
  const purposes = installed.connectors[entry].purposeUses
  assert.deepEqual(new Set(Object.keys(purposes)), new Set(operations))
  for (const uses of Object.values(purposes)) assert.deepEqual(uses, ['display'])
  const auth = await api('oauthProfiles', { workspaceID, installation, entry })
  assert.ok(['missingReview','untrustedComponent','unregistered'].includes(auth.availability), auth.availability)
  assert.ok(!auth.profiles.some(item => item.declaration === entry || item.origin === 'https://www.googleapis.com'))
  assert.equal(auth.manualScopes?.length ?? 0, 0)
  // Start as a writer with no connector, View, Widget, account or permissions.
  // Exercise the Chat selector and the host's verified package read, not just
  // the settings row. No model request or note is needed for this check.
  const draft = { id:randomUUID().toUpperCase(), area }
  const options = () => call('context/options', draft)
  const skillOptions = async () => (await options()).items.filter(item => item.kind === 'skill')
  assert.deepEqual(await skillOptions(), [])
  await change('bind', {binding:{area,installation,kind:'skill',entry,enabled:true,manual:true}})
  const writing = await catalog()
  assert.deepEqual(writing.bindings.map(item => item.kind), ['skill'])
  const [skill] = writing.bindings
  assert.ok(!skill.connector && !skill.connection)
  const {items,revision} = await options()
  const [option] = items.filter(item => item.kind === 'skill')
  assert.equal(option.id,skill.id)
  assert.equal(option.label,manifest.skills[0].name)
  assert.equal(option.preview,manifest.skills[0].description)
  const previewPath = 'context/preview/' + skill.id + '/' + revision
  const preview = await call(previewPath,draft)
  const guide = readFileSync(new URL('../component/' + manifest.skills[0].entry, import.meta.url), 'utf8')
  assert.ok(preview.text.endsWith(guide))
  const other = {id:randomUUID().toUpperCase()}
  assert.ok(!(await call('context/options',other)).items.some(item => item.id === skill.id))
  await change('remove',{binding:skill.id})
  assert.deepEqual(await skillOptions(), [])
  const removed = await call(previewPath,draft,true)
  assert.equal(removed,409)
  const chat = {noConnector:true,verifiedSkill:true,scopeIsolated:true,removed}
  const resource = '14'
  const binding = { area, installation, kind: 'connector', entry, enabled: true,
    operations: operations.slice(0, 5), resources: [resource], dataPurposes: ['display'] }
  // Binding choices cannot override the service ceiling. A purpose rule for
  // an unselected blog must be rejected even if that purpose is display.
  const wrongResource = await change('bind', { binding: { ...binding, resourcePurposes: {15:['display']} } }, true)
  const wrongPurpose = await change('bind', { binding: { ...binding, dataPurposes: ['display','unknown'] } }, true)
  const unknown = await change('bind', { binding: { ...binding, connection: randomUUID().toUpperCase() } }, true)
  assert.equal(unknown, 403)
  assert.equal((await catalog()).bindings.length, 0)
  // Retain the selection before sign-in. This must never grant an account or a write.
  await change('bind', { binding: {...binding, operations:['blogs'], resources:[]} })
  const [discovery] = (await catalog()).bindings
  assert.deepEqual(discovery.operations,['blogs'])
  assert.equal(discovery.resources?.length ?? 0,0)
  await change('remove', {binding:discovery.id})
  await change('bind', { binding })
  const [connector] = (await catalog()).bindings
  assert.equal(connector.kind, 'connector')
  assert.ok(!connector.connection)
  assert.deepEqual(new Set(connector.operations), new Set(binding.operations))
  assert.deepEqual(connector.resources, [resource])
  assert.ok(!connector.operations.some(id => ['publish','edit','create','schedule'].includes(id)))
  const checks = { chat, incompatible, wrongResource, wrongPurpose, unknown, availability: auth.availability }
  assert.deepEqual(installed.languages, ['en','zh-Hans'])
  for (const lang of installed.languages) {
    const names = JSON.parse(readFileSync(new URL('../component/locales/' + lang + '.json', import.meta.url)))
    for (const group of ['connectors','views','widgets','skills']) {
      for (const item of manifest[group] ?? []) {
        const key = group.slice(0,-1) + '.' + item.id + '.name'
        assert.equal(installed.locales[lang][key], names[key])
      }
    }
    for (const key of ['component.description','skill.blogger.description','view.blogger.description','widget.blogger.description']) {
      assert.equal(installed.locales[lang][key], names[key])
    }
    for (const row of widgetPresentation.sample.rows) {
      for (const ref of Object.values(row)) {
        const key = ref.slice('@l10n:'.length)
        assert.ok(names[key], key)
        assert.equal(installed.locales[lang][key], names[key], key)
        if (key.startsWith('tile.sample.')) assert.equal(oldClient.locales[lang][key], undefined, key)
      }
    }
    const hint = installed.locales[lang]['connector.blogger.resourceHint']
    assert.equal(hint, names['connector.blogger.resourceHint'])
    assert.match(hint, /123456789/)
  }
  for (const kind of ['view','widget']) {
    const item = manifest[kind + 's']?.[0]
    const widget = kind === 'widget'
    const page = widget ? liveWidget : readPage(item)
    const configuration = widget ? {resource} : undefined
    await change('bind', {binding: {area, installation, kind, entry, enabled:true, connector:connector.id, configuration}})
    const active = await catalog()
    const refs = [...JSON.stringify(page).matchAll(/@l10n:([\w.-]+)/g)]
    assert.ok(refs.length)
    for (const lang of installed.languages) {
      const names = JSON.parse(readFileSync(new URL('../component/locales/' + lang + '.json', import.meta.url)))
      for (const [,key] of refs) {
        if (key.startsWith('page.')) assert.equal(installed.locales[lang][key], undefined, key)
        assert.equal(active.installations[0].locales[lang][key], names[key], key)
      }
    }
    const bound = active.bindings.find(row => row.kind === kind)
    const scope = {area, binding:bound.id, version:bound.version, presentationVersion:4}
    if (widget) {
      const placement = planWidgetPlacement(active, bound, randomUUID().toUpperCase())
      if (placement) {
        const hiddenPage = await api('page', scope, true)
        assert.equal(hiddenPage, 403)
        const receipt = await api('widgetLayout', placement)
        checkWidgetPlacement(await catalog(), placement, receipt)
        checks.placement = { hiddenPage, verified: true }
      }
    }
    assert.deepEqual((await api('page',scope)).page, page)
    if (widget) {
      const oldPage = { ...scope, action: 'page', hostCapabilities: oldQuery.hostCapabilities }
      assert.deepEqual((await call('components/manage', oldPage)).page, liveWidget)
    }
    const unconnected = {}
    // Try real, schema-valid fixture inputs. The unsigned test ZIP must never
    // contact Google, grant a session, disclose queue counts or start a write.
    for (const ref of widget ? page.dataSources : page.actions) {
      const {input} = cases.find(v => v.operation === ref.operation && v.caller === kind && v.expect === 'accept')
      const denied = await api('invoke', { ...scope, operation:ref.operation, input,
        ...(widget ? {readOnly:true} : {}), requestID:randomUUID(), timeZone:'UTC', locale:widget ? 'zh-Hans' : 'en' }, true)
      assert.equal(denied,403,ref.operation)
      unconnected[ref.operation] = denied
    }
    assert.deepEqual(new Set(Object.keys(unconnected)),new Set(widget ? ['queue'] : operations))
    await change('remove',{binding:bound.id})
    const [closed] = (await catalog()).installations
    for (const lang of installed.languages) {
      for (const [,key] of refs) if (key.startsWith('page.')) assert.equal(closed.locales[lang][key], undefined, key)
    }
    checks[kind] = {unconnected, removed:await api('page',scope,true)}
  }
  await change('remove', { binding: connector.id })
  await change('bind', { binding: { area, installation, kind:'skill', entry, enabled:true } })
  assert.deepEqual((await catalog()).bindings.map(row => row.kind), ['skill'])
  assert.equal((await skillOptions()).length,1)
  checks.guidance = true
  await change('leave', membership)
  await change('uninstall', { installation })
  const final = await catalog()
  assert.equal(final.installations.length, 0)
  assert.equal(final.bindings.length, 0)
  console.log({ id:entry, ...checks, uninstalled:true })
} finally {
  if (child.exitCode === null && child.signalCode === null && child.pid) {
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
    await stopped
    clearTimeout(timer)
  }
  rmSync(home, { recursive: true, force: true })
}
