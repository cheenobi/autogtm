import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve, sep } from 'node:path'

const usage = 'Use pipeline.mjs list | show STAGE | example | install ABSOLUTE_SKILLS_DIRECTORY [STAGE]'
const check = (value, message = usage) => {
  if (!value) throw new Error(message)
}
const plain = text => typeof text === 'string' && text.trim() && !/[\r\n]/u.test(text)

function guide(catalog, id) {
  const entry = catalog.stages[id]
  const example = id === 'rehearsal' ? ['```json\n' + JSON.stringify(catalog.example, null, 2) + '\n```'] : []
  const header = '---\nname: autogtm-' + id + '\ndescription: ' + JSON.stringify(entry.description) + '\n---'
  return [header, '# ' + entry.title, ...catalog.start, '## Procedure', ...entry.steps, ...example,
    '## Return to the operator', entry.result, catalog.handoff].join('\n\n') + '\n'
}

function install(catalog, folder, stages) {
  check(folder && isAbsolute(folder) && lstatSync(folder, { throwIfNoEntry: false })?.isDirectory(),
    'Choose an existing absolute skills directory')
  const target = realpathSync(folder)
  const source = realpathSync(resolve(import.meta.dirname, '..'))
  const engine = resolve(source, '../../..')
  for (const root of [source, ...(existsSync(join(engine, 'packages/engine/src/main.vibe')) ? [engine] : [])]) {
    check(target !== root && !target.startsWith(root + sep), 'Install outside the engine and this skill')
  }
  const jobs = stages.map(id => {
    const dir = join(target, 'autogtm-' + id)
    check(!lstatSync(dir, { throwIfNoEntry: false }), 'Existing skill directory for ' + id + '. Nothing installed.')
    return { dir, text: guide(catalog, id) }
  })
  for (const { dir, text } of jobs) {
    mkdirSync(dir, { mode: 0o700 })
    writeFileSync(join(dir, 'SKILL.md'), text, { mode: 0o600, flag: 'wx' })
  }
  return { installed: stages.map(id => 'autogtm-' + id) }
}

function run(args) {
  const catalog = JSON.parse(readFileSync(new URL('../assets/pipeline.json', import.meta.url), 'utf8'))
  const entries = Object.entries(catalog.stages)
  check(entries.length && entries.every(([key, entry]) => /^[a-z][a-z0-9-]{0,54}$/u.test(key) &&
    plain(entry.description) && plain(entry.title) && entry.steps.length && entry.steps.every(plain) &&
    plain(entry.result)), 'Invalid pipeline catalog')
  const [op, value, stage] = args
  if (op === 'list' && args.length === 1) return entries.map(([id, entry]) => ({ id, description: entry.description }))
  if (op === 'example' && args.length === 1) return catalog.example
  if (op === 'show' && args.length === 2 && Object.hasOwn(catalog.stages, value)) return guide(catalog, value)
  if (op === 'install' && (args.length === 2 || args.length === 3 && Object.hasOwn(catalog.stages, stage))) {
    return install(catalog, value, stage ? [stage] : Object.keys(catalog.stages))
  }
  throw new Error(usage)
}

try {
  const value = run(process.argv.slice(2))
  process.stdout.write(typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n')
} catch (error) {
  process.stderr.write((error.code ? 'Check skill files and permissions (' + error.code + ')' : error.message) + '\n')
  process.exitCode = 1
}
