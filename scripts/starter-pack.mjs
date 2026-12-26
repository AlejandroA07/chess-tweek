// Makes the starter pack: about 5,000 Lichess puzzles (CC0) around the default rating of 1500, which
// a new copy of the app stores while the full snapshot downloads (docs/specs/player-rating.md).
//
//   node scripts/starter-pack.mjs <lichess_db_puzzle.csv.zst>
//
// The same snapshot always gives the same pack. The rows are copied as Lichess wrote them, so the
// ordinary import reads them. Get the file from https://database.lichess.org/#puzzles.
import { createReadStream, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { constants, createZstdDecompress, zstdCompressSync } from 'node:zlib'
import { root } from './run.mjs'

const TARGET = 'src/main/resources/training/starter-puzzles.csv.zst'
const SIZE = 5_000
/** PuzzleLevel.range(1500) and PuzzleLibraryFilter.standard. */
const LOW = 1250
const HIGH = 1550
/** At least this many of each theme, and this many from each of the two openings of Openings Puzzles. */
const PER_THEME = 40
const PER_OPENING = 300

const [source] = process.argv.slice(2)
if (source === undefined) throw new Error('Name the downloaded lichess_db_puzzle.csv.zst file.')

let header = null
const rows = []
for await (const line of createInterface({ input: createReadStream(source).pipe(createZstdDecompress()) })) {
  if (header === null) {
    header = line
    continue
  }
  const [id, fen, , ratingText, deviation, popularity, plays, themes, , openings] = line.split(',')
  const rating = Number(ratingText)
  if (rating < LOW || rating >= HIGH || Number(deviation) > 90 || Number(popularity) < 80 || Number(plays) < 200) continue
  // The solver's side is the opposite of the side to move before the opponent's first move.
  const solver = fen.split(' ')[1] === 'w' ? 'b' : 'w'
  rows.push({
    id, line, themes: themes.split(' '), rank: Number(popularity) * 1e6 + Number(plays),
    opening: solver === 'w' && openings.includes('London_System') ? 'london'
      : solver === 'b' && openings.includes('Caro-Kann_Defense') ? 'caro-kann' : null,
  })
}
// The best liked first, then the most played.
rows.sort((left, right) => right.rank - left.rank || (left.id < right.id ? -1 : 1))

const chosen = new Set()
const counts = new Map()
const take = (row) => {
  if (chosen.has(row)) return
  chosen.add(row)
  for (const key of [...row.themes, row.opening]) counts.set(key, (counts.get(key) ?? 0) + 1)
}
for (const row of rows) {
  if (row.opening !== null && (counts.get(row.opening) ?? 0) < PER_OPENING) take(row)
}
for (const row of rows) {
  if (row.themes.some((theme) => (counts.get(theme) ?? 0) < PER_THEME)) take(row)
}
// The rest evenly from the whole list, so the pack is as mixed as the library.
const rest = rows.filter((row) => !chosen.has(row))
const step = rest.length / (SIZE - chosen.size)
for (let index = 0; chosen.size < SIZE; index += 1) take(rest[Math.floor(index * step)])

const lines = [...chosen].sort((left, right) => (left.id < right.id ? -1 : 1)).map((row) => row.line)
const packed = zstdCompressSync(`${[header, ...lines].join('\n')}\n`, {
  params: { [constants.ZSTD_c_compressionLevel]: 19 },
})
writeFileSync(path.join(root, TARGET), packed)
console.log(`${lines.length} puzzles, ${packed.length} bytes, written to ${TARGET}.`)
