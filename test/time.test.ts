import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { normalizeSearchTimeRange } from '../src/time.js'

const NOW = Date.parse('2026-04-27T02:46:56.443Z')

describe('normalizeSearchTimeRange', () => {
  it('normalizes now without fractional seconds', () => {
    const range = normalizeSearchTimeRange('-15m', 'now', 'UTC', NOW)

    assert.equal(range.from, '2026-04-27T02:31:56Z')
    assert.equal(range.to, '2026-04-27T02:46:56Z')
  })

  it('normalizes supported relative offsets', () => {
    assert.equal(normalizeSearchTimeRange('-30s', 'now', 'UTC', NOW).from, '2026-04-27T02:46:26Z')
    assert.equal(normalizeSearchTimeRange('-1h', 'now', 'UTC', NOW).from, '2026-04-27T01:46:56Z')
    assert.equal(normalizeSearchTimeRange('-14d', 'now', 'UTC', NOW).from, '2026-04-13T02:46:56Z')
    assert.equal(normalizeSearchTimeRange('-1w', 'now', 'UTC', NOW).from, '2026-04-20T02:46:56Z')
  })

  it('keeps absolute UTC ISO timestamps valid and strips milliseconds', () => {
    const range = normalizeSearchTimeRange(
      '2026-04-13T00:00:00Z',
      '2026-04-13T02:46:56.443Z',
      'UTC',
      NOW
    )

    assert.equal(range.from, '2026-04-13T00:00:00Z')
    assert.equal(range.to, '2026-04-13T02:46:56Z')
  })

  it('interprets timezone-naive ISO timestamps using the provided timezone', () => {
    const range = normalizeSearchTimeRange(
      '2026-04-13T00:00:00',
      '2026-04-13T01:00:00',
      'America/Indiana/Indianapolis',
      NOW
    )

    assert.equal(range.from, '2026-04-13T04:00:00Z')
    assert.equal(range.to, '2026-04-13T05:00:00Z')
  })

  it('rejects invalid date strings clearly', () => {
    assert.throws(
      () => normalizeSearchTimeRange('not-a-date', 'now', 'UTC', NOW),
      /Invalid from time "not-a-date". Supported formats: now, -Ns, -Nm, -Nh, -Nd, -Nw, or ISO 8601./
    )
  })

  it('rejects invalid timezones for timezone-naive ISO timestamps', () => {
    assert.throws(
      () => normalizeSearchTimeRange('2026-04-13T00:00:00', '2026-04-13T01:00:00', 'Not/AZone', NOW),
      /Invalid timeZone "Not\/AZone"/
    )
  })

  it('rejects unsupported relative units clearly', () => {
    assert.throws(
      () => normalizeSearchTimeRange('-1mo', 'now', 'UTC', NOW),
      /Invalid from time "-1mo". Supported relative units are s, m, h, d, and w./
    )
  })

  it('validates from is before to after normalization', () => {
    assert.throws(
      () => normalizeSearchTimeRange('now', '-1h', 'UTC', NOW),
      /Invalid time range: from must be before to./
    )
  })
})
