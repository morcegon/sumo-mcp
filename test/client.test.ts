import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { SumoClient } from '../src/client.js'

describe('SumoClient search job time normalization', () => {
  afterEach(() => {
    mock.restoreAll()
  })

  it('sends the failing relative search range as Sumo-accepted timestamps', async () => {
    mock.method(Date, 'now', () => Date.parse('2026-04-27T02:46:56.443Z'))

    let requestBody: Record<string, unknown> | undefined
    const fetchMock = mock.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      requestBody = JSON.parse(String(init?.body))
      return new Response(JSON.stringify({ id: 'job-123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })
    mock.method(globalThis, 'fetch', fetchMock as typeof fetch)

    const client = new SumoClient({
      accessId: 'id',
      accessKey: 'key',
      apiEndpoint: 'https://api.us2.sumologic.com',
    })

    const jobId = await client.createSearchJob(
      '_sourceCategory=formstack/prod/cron/** "S3 cleanup"',
      '-14d',
      'now',
      'America/Indiana/Indianapolis'
    )

    assert.equal(jobId, 'job-123')
    assert.equal(fetchMock.mock.callCount(), 1)
    assert.deepEqual(requestBody, {
      query: '_sourceCategory=formstack/prod/cron/** "S3 cleanup"',
      from: '2026-04-13T02:46:56Z',
      to: '2026-04-27T02:46:56Z',
      timeZone: 'America/Indiana/Indianapolis',
    })
    assert.doesNotMatch(String(requestBody?.from), /\.\d{1,3}Z$/)
    assert.doesNotMatch(String(requestBody?.to), /\.\d{1,3}Z$/)
  })
})
