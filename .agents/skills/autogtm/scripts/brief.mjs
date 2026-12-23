import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

const requireValue = (condition, message) => {
  if (!condition) throw new Error(message)
}
const text = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 2000
const list = value => Array.isArray(value) && value.length > 0 && value.every(text)
const slug = value => text(value) && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value) && value.length <= 80
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const fields = (value, names) => object(value) && isDeepStrictEqual(Object.keys(value).sort(), [...names].sort())
const day = instant => new Date(instant).toISOString().slice(0, 10)
const validDate = value => text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && day(value) === value
const stat = path => lstatSync(path, { throwIfNoEntry: false })
const limit = 128 * 1024

function parse(input) {
  requireValue(Buffer.byteLength(input) <= limit, 'Input exceeds 128 KiB')
  try { return JSON.parse(input) } catch { throw new Error('Expected one JSON object') }
}

function local(root, relative, directory = false) {
  requireValue(text(relative) && !/[\\:\x00-\x1f]/.test(relative), 'Expected a local relative path')
  const parts = relative.split('/')
  let path = root
  for (const [index, part] of parts.entries()) {
    requireValue(part && part !== '.' && part !== '..' && part !== '.git', 'Unsafe path component')
    path = join(path, part)
    const info = stat(path)
    const folder = directory || index < parts.length - 1
    requireValue(folder ? !info || info.isDirectory() : info?.isFile(), 'Missing, linked or invalid path: ' + relative)
  }
  return path
}

function manifest(root, id) {
  const path = local(root, 'autogtm/projects/' + id + '.json')
  requireValue(stat(path).size <= limit, 'Manifest exceeds 128 KiB')
  const project = parse(readFileSync(path, 'utf8'))
  requireValue(fields(project, ['version', 'id', 'name', 'domain', 'owner', 'goal', 'voice', 'audiences',
    'sources', 'readFirst', 'guardrails', 'daily', 'weekly', 'metrics']) && project.version === 1 &&
    project.id === id && [project.name, project.owner, project.goal, project.voice, project.domain].every(text) &&
    /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(project.domain), 'Invalid project identity or fields')
  requireValue([project.audiences, project.readFirst, project.guardrails, project.daily, project.weekly].every(list),
    'Missing audiences, sources, guardrails or review steps')
  const sources = project.sources
  const known = key => slug(key) && Object.hasOwn(sources, key)
  requireValue(object(sources) && Object.keys(sources).every(slug) && project.readFirst.every(known), 'Invalid source key')
  for (const file of Object.values(sources)) {
    if (text(file) && file.endsWith('/')) {
      const path = local(root, file.slice(0, -1), true)
      requireValue(stat(path)?.isDirectory(), 'Missing source directory: ' + file)
    } else local(root, file)
  }
  const metrics = project.metrics
  requireValue(Array.isArray(metrics) && metrics.length && metrics.every(item =>
    fields(item, ['id', 'definition', 'source']) && slug(item.id) && text(item.definition) && known(item.source)) &&
    new Set(metrics.map(item => item.id)).size === metrics.length, 'Invalid or duplicate metric')
  return project
}

function measurement(value) {
  return fields(value, ['value', 'basis']) && Number.isFinite(value.value) && text(value.basis)
}

function grouped(value) {
  if (!fields(value, ['groups']) || !object(value.groups)) return false
  const entries = Object.entries(value.groups)
  return entries.some(([, m]) => measurement(m)) && entries.every(([id, m]) => slug(id) && (m === null || measurement(m)))
}

function validate(report, template, project) {
  requireValue(fields(report, Object.keys(template)), 'Submit only the completed handoff object')
  for (const key of ['version', 'project', 'domain', 'revision', 'cadence', 'date', 'window']) {
    requireValue(isDeepStrictEqual(report[key], template[key]), 'Review identity changed. Preview again.')
  }
  const { summary, evidence, holds, metrics, decision, next, lesson } = report
  requireValue(text(summary) && ['hold', 'continue', 'revise', 'stop'].includes(decision) &&
    Array.isArray(holds) && holds.every(text) && (decision !== 'hold' || holds.length), 'Include a summary, decision and any holds')
  requireValue(Array.isArray(evidence) && evidence.length && evidence.every(e =>
    fields(e, ['source', 'asOf', 'finding']) && text(e.source) && Object.hasOwn(project.sources, e.source) &&
    validDate(e.asOf) && e.asOf <= template.date && text(e.finding)), 'Cite a dated finding using a project source key')
  requireValue(fields(metrics, Object.keys(template.metrics)) && project.metrics.every(({ id, source }) => {
    const m = metrics[id]
    return m === null || ((measurement(m) || grouped(m)) && evidence.some(e => e.source === source))
  }), 'Each metric needs null or a measurement with evidence for its source. See format in the preview.')
  requireValue(fields(next, ['owner', 'action', 'due']) && text(next.owner) && text(next.action) &&
    validDate(next.due) && next.due >= template.date, 'Specify next owner, action and review date')
  requireValue(lesson === null || (fields(lesson, ['audience', 'finding', 'expires']) && text(lesson.audience) &&
    text(lesson.finding) && validDate(lesson.expires) && lesson.expires > template.date), 'Invalid lesson or expiry')
  requireValue(!/[\w.+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\/|\bBearer\s|-----BEGIN [\w ]*PRIVATE KEY/i.test(JSON.stringify(report)),
    'Remove contact details, links or secrets from the private handoff')
}

function record(root, target, report) {
  const encoded = JSON.stringify(report, null, 2) + '\n'
  requireValue(Buffer.byteLength(encoded) <= limit, 'Formatted handoff exceeds 128 KiB')
  const ignore = local(root, '.gitignore')
  requireValue(readFileSync(ignore, 'utf8').split(/\r?\n/).includes('/autogtm/runs/'), 'Ignore /autogtm/runs/ in the product .gitignore first')
  if (stat(join(root, '.git'))) {
    try { execFileSync('git', ['-C', root, 'check-ignore', '-q', '--', target], { stdio: 'ignore' }) }
    catch { throw new Error('The handoff must be ignored and untracked in this repository') }
  }
  const folder = local(root, target.slice(0, target.lastIndexOf('/')), true)
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const file = join(root, target)
  const tmp = join(folder, '.' + randomUUID())
  writeFileSync(tmp, encoded, { mode: 0o600, flag: 'wx' })
  try {
    linkSync(tmp, file)
    return { saved: true, target }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const existing = local(root, target)
    requireValue(stat(existing).size <= limit && isDeepStrictEqual(parse(readFileSync(existing, 'utf8')), report),
      'A different handoff exists. Preserve it and report corrections separately.')
    return { saved: false, unchanged: true, target }
  } finally { unlinkSync(tmp) }
}

function brief(args) {
  const today = day(Date.now())
  const mode = ['--record', '--validate'].includes(args.at(-1)) ? args.pop() : null
  const [folder, id, cadence, date = today] = args
  requireValue((args.length === 4 || (!mode && args.length === 3)) && text(folder) && slug(id) &&
    ['daily', 'weekly'].includes(cadence) && validDate(date) && date <= today,
    'Usage: node brief.mjs ROOT ID daily|weekly [YYYY-MM-DD] [--validate or --record with explicit date and JSON on stdin]')
  const root = realpathSync(folder)
  const project = manifest(root, id)
  const revision = createHash('sha256').update(JSON.stringify(project)).digest('hex')
  const before = days => day(Date.parse(date) - days * 86400000)
  const weekly = cadence === 'weekly'
  const window = weekly ? { start: before(7), end: before(1) } : { start: date, end: date }
  const target = 'autogtm/runs/' + id + '/' + cadence + '/' + date + '.json'
  const handoff = { version: 1, project: id, domain: project.domain, revision, cadence, date, window,
    decision: 'hold', summary: '', evidence: [], holds: [], metrics: Object.fromEntries(project.metrics.map(m => [m.id, null])),
    next: { owner: project.owner, action: '', due: '' }, lesson: null }
  const history = {}
  for (const kind of ['daily', 'weekly']) {
    const dir = 'autogtm/runs/' + id + '/' + kind
    const path = local(root, dir, true)
    const files = stat(path) ? readdirSync(path).filter(f => f.endsWith('.json') && validDate(f.slice(0, -5))).sort() : []
    const prior = files.filter(f => f < date + '.json').at(-1)
    const current = files.includes(date + '.json')
    const inWindow = weekly && kind === 'daily' ? files.filter(f => f >= window.start && f < date + '.json') : []
    for (const file of new Set([prior, current && date + '.json', ...inWindow].filter(Boolean))) {
      const saved = local(root, dir + '/' + file)
      requireValue(stat(saved).size <= limit, 'Oversized handoff: ' + file)
      const entry = parse(readFileSync(saved, 'utf8'))
      requireValue(entry?.version === 1 && entry.project === id && entry.domain === project.domain &&
        entry.cadence === kind && entry.date === file.slice(0, -5), 'Mismatched prior handoff: ' + dir + '/' + file)
    }
    history[kind] = { prior: prior ? dir + '/' + prior : null, current: current ? dir + '/' + date + '.json' : null,
      ...(weekly && kind === 'daily' ? { inWindow: inWindow.map(f => dir + '/' + f) } : {}) }
  }
  if (mode) {
    const report = parse(readFileSync(0, 'utf8'))
    validate(report, handoff, project)
    return mode === '--record' ? record(root, target, report) : { valid: true, saved: false, target }
  }
  const format = {
    decision: ['hold', 'continue', 'revise', 'stop'],
    evidence: [{ source: 'key from project.sources', asOf: 'YYYY-MM-DD', finding: 'dated aggregate observation' }],
    metric: { value: 3, basis: 'example count, units and coverage' },
    groupedMetric: { groups: { inbound: { value: 0.5, basis: '1 of 2' }, outbound: null } },
    lesson: { audience: 'segment', finding: 'supported conclusion', expires: 'YYYY-MM-DD' },
  }
  return { mode: 'local-review', project, window, history, target, format, handoff }
}

try { process.stdout.write(JSON.stringify(brief(process.argv.slice(2)), null, 2) + '\n') }
catch (error) {
  process.stderr.write((error.code ? 'Check repository and file access (' + error.code + ')' : error.message) + '\n')
  process.exitCode = 1
}
