import { DateTime } from 'luxon'

const RELATIVE_TIME_RE = /^-(\d+)([smhdw])$/
const RELATIVE_WITH_UNSUPPORTED_UNIT_RE = /^-\d+[a-zA-Z]+$/
const EXPLICIT_ZONE_RE = /(?:[zZ]|[+-]\d{2}:?\d{2})$/
const SUPPORTED_FORMATS = 'now, -Ns, -Nm, -Nh, -Nd, -Nw, or ISO 8601'

export interface NormalizedSearchTimeRange {
  from: string
  to: string
}

interface NormalizedTime {
  value: string
  millis: number
}

function toSumoTimestamp(dt: DateTime): NormalizedTime {
  const utc = dt.toUTC().set({ millisecond: 0 })
  return {
    value: utc.toFormat("yyyy-MM-dd'T'HH:mm:ss'Z'"),
    millis: utc.toMillis(),
  }
}

function validateTimeZone(timeZone: string): void {
  if (!DateTime.now().setZone(timeZone).isValid) {
    throw new Error(`Invalid timeZone "${timeZone}". Use a valid IANA time zone such as "UTC" or "America/New_York".`)
  }
}

function relativeDuration(amount: number, unit: string): Record<string, number> {
  switch (unit) {
    case 's':
      return { seconds: amount }
    case 'm':
      return { minutes: amount }
    case 'h':
      return { hours: amount }
    case 'd':
      return { days: amount }
    case 'w':
      return { weeks: amount }
    default:
      throw new Error(`Unsupported relative unit "${unit}".`)
  }
}

function normalizeSearchTime(input: string, label: 'from' | 'to', timeZone: string, nowMs: number): NormalizedTime {
  const value = input.trim()

  if (value === 'now') {
    return toSumoTimestamp(DateTime.fromMillis(nowMs, { zone: 'utc' }))
  }

  const relativeMatch = value.match(RELATIVE_TIME_RE)
  if (relativeMatch) {
    const amount = Number(relativeMatch[1])
    if (amount <= 0) {
      throw new Error(`Invalid ${label} time "${input}". Relative time amount must be greater than zero.`)
    }

    return toSumoTimestamp(DateTime.fromMillis(nowMs, { zone: 'utc' }).minus(relativeDuration(amount, relativeMatch[2])))
  }

  if (RELATIVE_WITH_UNSUPPORTED_UNIT_RE.test(value)) {
    throw new Error(`Invalid ${label} time "${input}". Supported relative units are s, m, h, d, and w.`)
  }

  const dt = EXPLICIT_ZONE_RE.test(value)
    ? DateTime.fromISO(value, { setZone: true })
    : (() => {
        validateTimeZone(timeZone)
        return DateTime.fromISO(value, { zone: timeZone })
      })()

  if (!dt.isValid) {
    throw new Error(`Invalid ${label} time "${input}". Supported formats: ${SUPPORTED_FORMATS}.`)
  }

  return toSumoTimestamp(dt)
}

export function normalizeSearchTimeRange(
  from: string,
  to: string,
  timeZone: string,
  nowMs = Date.now()
): NormalizedSearchTimeRange {
  const normalizedFrom = normalizeSearchTime(from, 'from', timeZone, nowMs)
  const normalizedTo = normalizeSearchTime(to, 'to', timeZone, nowMs)

  if (normalizedFrom.millis >= normalizedTo.millis) {
    throw new Error(
      `Invalid time range: from must be before to. Normalized from=${normalizedFrom.value}, to=${normalizedTo.value}.`
    )
  }

  return { from: normalizedFrom.value, to: normalizedTo.value }
}
