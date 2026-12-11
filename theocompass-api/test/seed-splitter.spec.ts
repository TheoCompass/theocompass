import seedSql from '../seed.sql?raw'
import { describe, expect, it } from 'vitest'

// `db:seed-local` feeds seed.sql to `wrangler d1 execute --file`. Its splitter
// treats a bare ` CASE ` / ` BEGIN ` token as the start of a compound statement
// and only accepts `END;` or `END ` as the end, so a CASE whose block ends in
// `END)` or `END,` swallows every following statement into one query and the
// seed dies with "statement too long: SQLITE_TOOBIG". These tests guard the
// generated artifact, not a formatting habit: a future CASE/BEGIN in the seed
// SQL fails here before it reaches the database.

/** Drop line comments and single-quoted literals: the splitter ignores both,
 *  so only the remaining text can start a compound statement. */
function sqlOutsideLiterals(sql: string): string {
  let out = ''
  let inString = false
  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i]
    if (inString) {
      if (char === "'") {
        if (sql[i + 1] === "'") {
          i += 1
          continue
        }
        inString = false
      }
      continue
    }
    if (char === "'") {
      inString = true
      continue
    }
    if (char === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') i += 1
      out += '\n'
      continue
    }
    out += char
  }
  return out
}

describe('seed.sql', () => {
  const sql = seedSql

  it('carries no CASE/BEGIN token that the wrangler file splitter would merge on', () => {
    const body = sqlOutsideLiterals(sql)
    const compounds = body.match(/(?<![A-Za-z_])(CASE|BEGIN)(?![A-Za-z_])/g) ?? []
    expect(compounds, 'replace the expression or keep it out of seed.sql').toEqual([])
  })

  it('still backfills selected-option ids inside the seed itself', () => {
    expect(sql).toContain('-- BACKFILL: selected-option ids')
    expect(sql).toContain('SET answer_option_ids = (')
  })
})
