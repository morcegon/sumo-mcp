import type { SumoConfig } from './config.js'
import { normalizeSearchTimeRange } from './time.js'

export class SumoApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export class SumoAuthError extends SumoApiError {
  constructor() {
    super(401, 'Invalid Sumologic credentials. Check SUMO_ACCESS_ID and SUMO_ACCESS_KEY.')
  }
}

export class SumoRateLimitError extends SumoApiError {
  constructor() {
    super(429, 'Sumologic rate limit exceeded. Try again in a few seconds.')
  }
}

export class SumoTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Search job timed out after ${timeoutMs / 1000}s. Try a narrower time range or simpler query.`)
  }
}

export interface SearchJobStatus {
  state: string
  messageCount: number
  recordCount: number
  pendingWarnings: string[]
  pendingErrors: string[]
}

export interface Field {
  name: string
  fieldType: string
}

export interface SearchMessage {
  map: Record<string, string>
}

export interface SearchRecord {
  map: Record<string, string>
}

interface SearchMessagesResponse {
  fields: Field[]
  messages: SearchMessage[]
}

interface SearchRecordsResponse {
  fields: Field[]
  records: SearchRecord[]
}

export interface Collector {
  id: number
  name: string
  collectorType: string
  alive: boolean
  [key: string]: unknown
}

const JOB_STATE_DONE = 'DONE GATHERING RESULTS'

interface PageResult<T> {
  fields: Field[]
  items: T[]
}

export class SumoClient {
  private authHeader: string
  private baseUrl: string

  constructor(config: SumoConfig) {
    this.authHeader = 'Basic ' + Buffer.from(`${config.accessId}:${config.accessKey}`).toString('base64')
    this.baseUrl = config.apiEndpoint
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = `${this.baseUrl}${path}`
    const headers: Record<string, string> = {
      Authorization: this.authHeader,
      Accept: 'application/json',
    }

    const init: RequestInit = { method, headers }

    if (body) {
      headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(body)
    }

    const res = await fetch(url, init)

    if (res.status === 401) throw new SumoAuthError()
    if (res.status === 429) throw new SumoRateLimitError()

    if (!res.ok) {
      const text = await res.text().catch(() => 'Unknown error')
      throw new SumoApiError(res.status, `Sumo API error ${res.status}: ${text}`)
    }

    if (res.status === 204) return undefined as T

    return res.json() as Promise<T>
  }

  async createSearchJob(query: string, from: string, to: string, timeZone: string): Promise<string> {
    const timeRange = normalizeSearchTimeRange(from, to, timeZone)
    const result = await this.request<{ id: string }>('POST', '/api/v1/search/jobs', {
      query,
      from: timeRange.from,
      to: timeRange.to,
      timeZone,
    })
    return result.id
  }

  async pollSearchJob(jobId: string): Promise<SearchJobStatus> {
    return this.request<SearchJobStatus>('GET', `/api/v1/search/jobs/${jobId}`)
  }

  private async fetchMessages(jobId: string, offset: number, limit: number): Promise<PageResult<SearchMessage>> {
    const res = await this.request<SearchMessagesResponse>(
      'GET',
      `/api/v1/search/jobs/${jobId}/messages?offset=${offset}&limit=${limit}`
    )
    return { fields: res.fields, items: res.messages }
  }

  private async fetchRecords(jobId: string, offset: number, limit: number): Promise<PageResult<SearchRecord>> {
    const res = await this.request<SearchRecordsResponse>(
      'GET',
      `/api/v1/search/jobs/${jobId}/records?offset=${offset}&limit=${limit}`
    )
    return { fields: res.fields, items: res.records }
  }

  async deleteSearchJob(jobId: string): Promise<void> {
    await this.request<void>('DELETE', `/api/v1/search/jobs/${jobId}`)
  }

  async waitForJob(jobId: string, timeoutMs = 120_000): Promise<SearchJobStatus> {
    const start = Date.now()
    let interval = 500

    while (true) {
      const status = await this.pollSearchJob(jobId)

      if (status.pendingErrors?.length > 0) {
        throw new SumoApiError(400, `Search job errors: ${status.pendingErrors.join(', ')}`)
      }

      if (status.state === JOB_STATE_DONE) {
        return status
      }

      if (Date.now() - start > timeoutMs) {
        throw new SumoTimeoutError(timeoutMs)
      }

      console.error(`[sumo-mcp] polling job ${jobId}: state=${status.state}, messages=${status.messageCount}`)
      await new Promise((r) => setTimeout(r, interval))
      interval = Math.min(interval * 2, 5_000)
    }
  }

  private async executeSearchJob<T>(
    query: string,
    from: string,
    to: string,
    timeZone: string,
    maxResults: number,
    getCount: (status: SearchJobStatus) => number,
    fetchPage: (jobId: string, offset: number, limit: number) => Promise<PageResult<T>>
  ): Promise<{ fields: Field[]; items: T[]; totalCount: number }> {
    const jobId = await this.createSearchJob(query, from, to, timeZone)

    try {
      const status = await this.waitForJob(jobId)
      const totalCount = getCount(status)
      const items: T[] = []
      let offset = 0
      let fields: Field[] = []
      const pageSize = Math.min(maxResults, 10_000)

      while (items.length < maxResults && offset < totalCount) {
        const limit = Math.min(pageSize, maxResults - items.length)
        const page = await fetchPage(jobId, offset, limit)
        if (offset === 0) fields = page.fields
        for (const item of page.items) items.push(item)
        offset += page.items.length
        if (page.items.length === 0) break
      }

      return { fields, items, totalCount }
    } finally {
      await this.deleteSearchJob(jobId).catch((e) =>
        console.error(`[sumo-mcp] failed to delete job ${jobId}:`, e)
      )
    }
  }

  async searchAndGetMessages(
    query: string,
    from: string,
    to: string,
    timeZone: string,
    maxResults: number
  ): Promise<{ fields: Field[]; messages: SearchMessage[]; totalCount: number }> {
    const result = await this.executeSearchJob(
      query, from, to, timeZone, maxResults,
      (s) => s.messageCount,
      (jobId, offset, limit) => this.fetchMessages(jobId, offset, limit)
    )
    return { fields: result.fields, messages: result.items, totalCount: result.totalCount }
  }

  async searchAndGetRecords(
    query: string,
    from: string,
    to: string,
    timeZone: string,
    maxResults: number
  ): Promise<{ fields: Field[]; records: SearchRecord[]; totalCount: number }> {
    const result = await this.executeSearchJob(
      query, from, to, timeZone, maxResults,
      (s) => s.recordCount,
      (jobId, offset, limit) => this.fetchRecords(jobId, offset, limit)
    )
    return { fields: result.fields, records: result.items, totalCount: result.totalCount }
  }

  async listCollectors(): Promise<Collector[]> {
    const collectors: Collector[] = []
    let offset = 0
    const limit = 1000

    while (true) {
      const result = await this.request<{ collectors: Collector[] }>(
        'GET',
        `/api/v1/collectors?limit=${limit}&offset=${offset}`
      )
      for (const c of result.collectors) collectors.push(c)
      if (result.collectors.length < limit) break
      offset += result.collectors.length
    }

    return collectors
  }

  async getCollector(id: number): Promise<Collector> {
    const result = await this.request<{ collector: Collector }>('GET', `/api/v1/collectors/${id}`)
    return result.collector
  }
}
