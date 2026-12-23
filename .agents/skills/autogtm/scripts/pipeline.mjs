import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve, sep } from 'node:path'

const usage = 'Use pipeline.mjs list | show SKILL | example | install ABSOLUTE_SKILLS_DIRECTORY [SKILL]'
const marker = '.autogtm.json'
const library = realpathSync(resolve(import.meta.dirname, '../..'))
const engine = resolve(library, '../..')
const fromCheckout = existsSync(join(engine, 'packages/engine/src/main.vibe'))
const check = (value, message = usage) => {
  if (!value) throw new Error(message)
}
const sha = data => createHash('sha256').update(data).digest('hex')
const entry = path => lstatSync(path, { throwIfNoEntry: false })

function skills() {
  return readdirSync(library).filter(name => /^(?:autogtm(?:-[a-z]+)?|cua)$/u.test(name) && entry(join(library, name, 'SKILL.md'))?.isFile())
    .sort().map(name => {
      const text = readFileSync(join(library, name, 'SKILL.md'), 'utf8')
      const [, title, quoted, plain] = /^---\nname: ([a-z-]+)\ndescription: (?:'([^\n]+)'|([^\n]+))\n---\n/u.exec(text) ?? []
      const description = quoted?.replaceAll("''", "'") ?? plain
      check(title === name && description, 'Invalid skill ' + name)
      return { id: name, description, text }
    })
}

function contents(dir) {
  return new Map(readdirSync(dir, { recursive: true }).sort().flatMap(file => {
    const found = entry(join(dir, file))
    if (found.isDirectory() || file === marker) return []
    check(found.isFile(), 'Unexpected link or device in ' + dir)
    return [[file, readFileSync(join(dir, file))]]
  }))
}

function untouched(dir) {
  if (!entry(dir)?.isDirectory() || !entry(join(dir, marker))?.isFile()) return false
  const { files } = JSON.parse(readFileSync(join(dir, marker), 'utf8'))
  const present = contents(dir)
  return present.size === Object.keys(files).length && [...present].every(([file, data]) => files[file] === sha(data))
}

function install(folder, chosen) {
  check(folder && isAbsolute(folder) && entry(folder)?.isDirectory(), 'Choose an existing absolute skills directory')
  const target = realpathSync(folder)
  for (const root of [library, ...(fromCheckout ? [engine] : [])]) {
    check(target !== root && !target.startsWith(root + sep), 'Install outside the engine and these skills')
  }
  const jobs = chosen.map(({ id }) => {
    const dir = join(target, id)
    const update = !!entry(dir)
    check(!update || untouched(dir), 'Existing or edited skill directory for ' + id + '. Nothing installed.')
    return { id, dir, update, files: contents(join(library, id)) }
  })
  for (const { dir, update, files } of jobs) {
    if (update) rmSync(dir, { recursive: true })
    mkdirSync(dir, { mode: 0o700 })
    for (const [file, data] of files) {
      mkdirSync(dirname(join(dir, file)), { recursive: true, mode: 0o700 })
      writeFileSync(join(dir, file), data, { mode: 0o600, flag: 'wx' })
    }
    const record = { ...(fromCheckout ? { checkout: engine } : {}), files: Object.fromEntries([...files].map(([file, data]) => [file, sha(data)])) }
    writeFileSync(join(dir, marker), JSON.stringify(record, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
  }
  return { installed: jobs.filter(job => !job.update).map(job => job.id), updated: jobs.filter(job => job.update).map(job => job.id) }
}

function run(args) {
  const all = skills()
  const [op, value, name] = args
  const pick = key => all.filter(row => row.id === key || row.id === 'autogtm-' + key)
  if (op === 'list' && args.length === 1) return all.map(({ id, description }) => ({ id, description }))
  if (op === 'example' && args.length === 1) return JSON.parse(readFileSync(join(library, 'autogtm-simulate/assets/example.json'), 'utf8'))
  if (op === 'show' && args.length === 2 && pick(value).length === 1) return pick(value)[0].text
  if (op === 'install' && (args.length === 2 || args.length === 3 && pick(name).length === 1)) return install(value, name ? pick(name) : all)
  throw new Error(usage)
}

try {
  const value = run(process.argv.slice(2))
  process.stdout.write(typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n')
} catch (error) {
  process.stderr.write((error.code ? 'Check skill files and permissions (' + error.code + ')' : error.message) + '\n')
  process.exitCode = 1
}
