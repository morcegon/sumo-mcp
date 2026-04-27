# sumo-mcp

A [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server that connects AI assistants to [Sumo Logic](https://www.sumologic.com/). Search logs, run aggregate queries, and manage collectors directly from Claude, Cursor, or any MCP-compatible client.

## Features

- **Log Search** — Run Sumo Logic queries and retrieve matching log messages
- **Aggregate Queries** — Execute queries with `count`, `sum`, `avg`, `group by`, `timeslice`, and other operators
- **Collector Management** — List all collectors and inspect individual collector details
- **Flexible Time Ranges** — Supports ISO 8601 timestamps and relative times (`now`, `-15m`, `-1h`, `-7d`, `-1w`)
- **Automatic Pagination** — Handles large result sets transparently (up to 10,000 results)
- **Async Job Handling** — Manages Sumo Logic's job-based search API with exponential backoff polling

## Tools

| Tool | Description |
|------|-------------|
| `search_logs` | Search raw log messages matching a query |
| `get_records` | Run aggregate queries and return computed records |
| `list_collectors` | List all Sumo Logic collectors with status |
| `get_collector` | Get detailed info for a specific collector by ID |

## Prerequisites

- [Node.js](https://nodejs.org/) 22 or later
- A Sumo Logic account with API access credentials ([how to generate](https://help.sumologic.com/docs/manage/security/access-keys/))

## Installation

### From source

```bash
git clone https://github.com/morcegon/sumo-mcp.git
cd sumo-mcp
npm install
npm run build
```

## Configuration

The server requires three environment variables:

| Variable | Description | Example |
|----------|-------------|---------|
| `SUMO_ACCESS_ID` | Your Sumo Logic access ID | `suXXXXXXXXXXXXXX` |
| `SUMO_ACCESS_KEY` | Your Sumo Logic access key | `XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX` |
| `SUMO_API_ENDPOINT` | Your Sumo Logic API endpoint | `https://api.us2.sumologic.com` |

### API Endpoints by Deployment

| Deployment | Endpoint |
|------------|----------|
| US1 | `https://api.sumologic.com` |
| US2 | `https://api.us2.sumologic.com` |
| EU | `https://api.eu.sumologic.com` |
| AU | `https://api.au.sumologic.com` |
| DE | `https://api.de.sumologic.com` |
| JP | `https://api.jp.sumologic.com` |
| CA | `https://api.ca.sumologic.com` |
| IN | `https://api.in.sumologic.com` |
| FED | `https://api.fed.sumologic.com` |

See the [Sumo Logic documentation](https://help.sumologic.com/docs/api/getting-started/#sumo-logic-endpoints-by-deployment-and-firewall-security) for the full list.

## Usage with MCP Clients

### Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "sumo-mcp": {
      "command": "node",
      "args": ["/path/to/sumo-mcp/dist/index.js"],
      "env": {
        "SUMO_ACCESS_ID": "your-access-id",
        "SUMO_ACCESS_KEY": "your-access-key",
        "SUMO_API_ENDPOINT": "https://api.us2.sumologic.com"
      }
    }
  }
}
```

### Claude Code

Add to your `.claude/settings.json` or use the CLI:

```json
{
  "mcpServers": {
    "sumo-mcp": {
      "command": "node",
      "args": ["/path/to/sumo-mcp/dist/index.js"],
      "env": {
        "SUMO_ACCESS_ID": "your-access-id",
        "SUMO_ACCESS_KEY": "your-access-key",
        "SUMO_API_ENDPOINT": "https://api.us2.sumologic.com"
      }
    }
  }
}
```

### Cursor

Add to your Cursor MCP settings:

```json
{
  "mcpServers": {
    "sumo-mcp": {
      "command": "node",
      "args": ["/path/to/sumo-mcp/dist/index.js"],
      "env": {
        "SUMO_ACCESS_ID": "your-access-id",
        "SUMO_ACCESS_KEY": "your-access-key",
        "SUMO_API_ENDPOINT": "https://api.us2.sumologic.com"
      }
    }
  }
}
```

### Updating MCP Clients

After pulling a new version of this server, run `npm install` if dependencies changed and `npm run build` to refresh `dist/index.js`. Then restart the MCP client or server process so the client loads the rebuilt server and refreshed tool schemas.

## Tool Reference

### search_logs

Search raw log messages from Sumo Logic.

**Parameters:**

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `query` | string | yes | — | Sumo Logic search query |
| `from` | string | yes | — | Start time (`now`, relative, or ISO 8601) |
| `to` | string | yes | — | End time (`now`, relative, or ISO 8601) |
| `timeZone` | string | no | `UTC` | Timezone for timezone-naive ISO inputs |
| `maxResults` | number | no | `100` | Max messages to return (1–10,000) |

**Example queries:**

```
# Search for errors in the last 15 minutes
query: "_sourceCategory=prod/app error"
from: "-15m"
to: "now"

# Search a specific time window
query: "_sourceCategory=prod/api | where status >= 500"
from: "2024-01-15T00:00:00Z"
to: "2024-01-15T01:00:00Z"
```

### get_records

Run aggregate queries and return computed records. Use this for queries that include operators like `count`, `sum`, `avg`, `group by`, `timeslice`, etc.

**Parameters:** Same as `search_logs`.

**Example queries:**

```
# Count errors by status code in the last hour
query: "_sourceCategory=prod/api | where status >= 400 | count by status"
from: "-1h"
to: "now"

# Average response time over 5-minute intervals
query: "_sourceCategory=prod/api | timeslice 5m | avg(response_time) by _timeslice"
from: "-6h"
to: "now"
```

### list_collectors

List all Sumo Logic collectors with their ID, name, type, and alive status.

**Parameters:** None.

### get_collector

Get detailed information about a specific collector.

**Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `id` | number | yes | Numeric collector ID |

## Time Format Reference

The `from` and `to` parameters accept:

| Format | Example | Description |
|--------|---------|-------------|
| Keyword | `now` | Current time from the MCP server clock |
| Relative seconds | `-30s` | 30 seconds ago |
| Relative minutes | `-15m` | 15 minutes ago |
| Relative hours | `-1h` | 1 hour ago |
| Relative days | `-7d` | 7 days ago |
| Relative weeks | `-1w` | 1 week ago |
| ISO 8601 with zone | `2024-01-15T00:00:00Z` | Absolute timestamp |
| ISO 8601 with milliseconds | `2024-01-15T00:00:00.123Z` | Absolute timestamp; milliseconds are removed before calling Sumo Logic |
| ISO 8601 without zone | `2024-01-15T00:00:00` | Interpreted in the provided `timeZone` |

Before creating a Sumo Logic search job, the server normalizes all accepted time values to second-precision UTC timestamps such as `2024-01-15T00:00:00Z`. This avoids Sumo Search Job API rejections for fractional seconds and gives MCP clients a stable way to use relative time ranges. Relative times use the MCP server's real clock, not any current date stated by the calling LLM.

Timezone-aware parsing is handled with [Luxon](https://www.npmjs.com/package/luxon). Luxon was chosen over Moment.js because Moment's maintainers discourage new Moment usage and describe it as a legacy maintenance-mode project; Luxon has no runtime dependencies and uses the platform `Intl` timezone support.

## Development

```bash
# Install dependencies
npm install

# Run in development mode (auto-compiles TypeScript)
npm run dev

# Run tests
npm test

# Build for production
npm run build

# Run the built server
npm start
```

## Architecture

```
src/
  index.ts          # Server entry point — wires config, client, and tools
  config.ts         # Loads and validates environment variables
  client.ts         # Sumo Logic API client with job management
  time.ts           # Search time parsing, normalization, and validation
  tools/
    search.ts       # search_logs tool
    records.ts      # get_records tool
    collectors.ts   # list_collectors and get_collector tools
    error.ts        # Error formatting utility
```

The server communicates over stdio using the MCP protocol. All Sumo Logic searches are asynchronous — the client creates a search job, polls for completion with exponential backoff (500ms to 5s), fetches paginated results, and cleans up the job.

## License

[MIT](LICENSE)
