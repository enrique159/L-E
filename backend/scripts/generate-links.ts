/**
 * Genera un enlace personal por invitado para la invitación.
 *
 * Uso:
 *   npm run links -- --base-url https://tudominio.com
 *   npm run links -- --base-url https://tudominio.com --format csv --output enlaces.csv
 *
 * También lee INVITATION_BASE_URL desde backend/.env.
 * Genera un enlace por cada registro de invitado (?guest=<id>). Los
 * acompañantes viajan dentro del invitado (companionNames) y confirman
 * desde el enlace del titular.
 */
import fs from 'node:fs'
import { listAllTreenviteGuests, TreenviteGuest } from '../src/services/treenvite'

export interface LinkRow {
  name: string
  rsvp: string
  link: string
}

export function buildLinkRows(
  guests: TreenviteGuest[],
  baseUrl: string,
  param: string,
): LinkRow[] {
  // Un enlace por cada registro de invitado. Los acompañantes viajan dentro
  // del invitado (companionNames) y el árbol de parentesco no los define,
  // así que no se excluye a nadie por parentId.
  return guests
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map((guest) => ({
      name: guest.name,
      rsvp: guest.rsvp,
      link: `${baseUrl}/?${param}=${guest.id}`,
    }))
}

export function formatTable(rows: LinkRow[]): string {
  const width = Math.max(...rows.map((row) => row.name.length), 'nombre'.length)
  return [
    `${'nombre'.padEnd(width)}  estado     enlace`,
    ...rows.map((row) => `${row.name.padEnd(width)}  ${row.rsvp.padEnd(10)} ${row.link}`),
  ].join('\n')
}

export function formatCsv(rows: LinkRow[]): string {
  return [
    'nombre,estado,enlace',
    ...rows.map((row) => [toCsvCell(row.name), row.rsvp, toCsvCell(row.link)].join(',')),
  ].join('\n')
}

interface Options {
  baseUrl: string
  format: 'table' | 'csv'
  output?: string
  param: string
}

function parseArgs(): Options {
  const args = process.argv.slice(2)
  const get = (name: string): string | undefined => {
    const prefixed = args.find((arg) => arg.startsWith(`${name}=`))
    if (prefixed) return prefixed.slice(name.length + 1)
    const index = args.indexOf(name)
    if (index !== -1 && args[index + 1] && !args[index + 1].startsWith('--')) {
      return args[index + 1]
    }
    return undefined
  }

  const baseUrl = (get('--base-url') ?? process.env.INVITATION_BASE_URL ?? '').replace(/\/$/, '')
  if (!baseUrl) {
    console.error(
      'Falta la URL base de la invitación. Pásala con --base-url https://tudominio.com o define INVITATION_BASE_URL en backend/.env',
    )
    process.exit(1)
  }

  const format = get('--format') ?? 'table'
  if (format !== 'table' && format !== 'csv') {
    console.error('Formato inválido. Usa --format table|csv')
    process.exit(1)
  }

  return {
    baseUrl,
    format,
    output: get('--output'),
    param: (get('--param') ?? 'guest').replace(/^\?/, ''),
  }
}

function toCsvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

async function main() {
  const options = parseArgs()
  const guests = await listAllTreenviteGuests()
  const rows = buildLinkRows(guests, options.baseUrl, options.param)
  const rendered = options.format === 'csv' ? formatCsv(rows) : formatTable(rows)

  if (options.output) {
    fs.writeFileSync(options.output, `${rendered}\n`, 'utf8')
    console.log(`Enlaces de ${rows.length} invitados escritos en ${options.output}`)
  } else {
    console.log(rendered)
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
