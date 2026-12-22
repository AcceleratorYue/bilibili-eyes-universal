# bilibili-eyes-universal

Cross-host, AstrBot-free **Bilibili perception core + CLI + MCP Server + DSH Bundle (with a dedicated sidebar console panel)**.

Derived from [`AcceleratorYue/astrbot_plugin_bilibili_eyes`](https://github.com/AcceleratorYue/astrbot_plugin_bilibili_eyes) v1.3.2, decoupled from any single chat-bot framework so it runs in **DeepSeek Harness (DSH)**, DSH-based bots, Cursor, Claude Desktop, Cherry Studio, or any custom Python/Node/Go agent runtime.

## Architecture

```
src/
  bilibili_eyes_core/     Zero-dependency pure-Python core (WBI, API client, dynamics, comments, cache, TaskStore)
    ports.py              EyesConfig (env/dataclass), LlmPort, SttPort, LlmPortContextAdapter
    facade.py             Host-agnostic BilibiliEyesFacade (lazy-loads Pillow / ffmpeg / RapidOCR / qrcode)
    eyes_*.py             Direct portable modules with relative imports and stdlib logging fallback
  bilibili_eyes_mcp/
    server.py             Standard MCP Server (stdio / streamable-http / sse) with ImageContent support
    cli.py                JSON-stdout CLI (`bilibili-eyes-cli`) for any host/language
dsh-bundle/               Ready-to-install DSH bundle (`@local/bilibili-eyes-dsh`)
  cordis.patch.yml        Mounts @deepseek-ai/dsh-mcp-client + Host RPC bridge
  index.js                Host RPC channel (`/bilibili-eyes`) bridging panel -> CLI
  client.js               Dedicated DSH sidebar panel (Overview / Tasks / Dynamics / Cache)
  locale/{en,zh}.json     Bundle metadata & localization
  icon.svg                Original icon
```

## Installation (optional extras)

Core has **zero binary dependencies** (pure Python 3.10+ stdlib):

```bash
pip install .                  # core only (text/UP/dynamics/comments/subtitles/cache/tasks)
pip install ".[mcp]"           # + MCP server (FastMCP / official mcp SDK)
pip install ".[media]"         # + imageio-ffmpeg & Pillow (video frame extraction)
pip install ".[ocr]"           # + RapidOCR (dynamic image OCR & embedded video subtitles)
pip install ".[all]"           # everything including qrcode
```

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `BILIBILI_SESSDATA` | (empty) | Optional Bilibili login cookie (required for dynamics/full comments/subtitles). Never logged or returned. |
| `BILIBILI_EYES_DATA_DIR` | `~/.bilibili-eyes` | Cache/task/credentials directory. Point it at AstrBot's plugin data dir to share cache & login state. |
| `BILIBILI_EYES_TIMEOUT` | `20` | Request timeout (seconds) |
| `BILIBILI_EYES_INTERVAL` | `0.8` | Request throttle interval (seconds) |
| `BILIBILI_EYES_DYNAMIC_OCR` | `true` | Enable RapidOCR on dynamic images |
| `BILIBILI_EYES_DYNAMIC_COMMENTS` | `true` | Include pinned/hot comments on dynamics |
| `BILIBILI_EYES_OCR_ENGINE` | `auto` | OCR engine (`auto` / `rapidocr`) |
| `BILIBILI_EYES_OCR_GPU` | `auto` | `auto` / `cpu` / `cuda` / `dml` |
| `BILIBILI_EYES_PYTHON` | `python3` | Python executable used by `dsh-bundle/` |

## MCP Server (works with any MCP host)

### stdio (DSH / Claude Desktop / Cursor / Cherry Studio)

```json
{
  "mcpServers": {
    "bilibili": {
      "command": "python3",
      "args": ["-m", "bilibili_eyes_mcp.server"],
      "env": {
        "BILIBILI_EYES_DATA_DIR": "/path/to/data",
        "BILIBILI_SESSDATA": "${BILIBILI_SESSDATA}"
      }
    }
  }
}
```

### Streamable HTTP (shared service for multi-bot deployments)

```bash
bilibili-eyes-mcp --transport streamable-http --host 127.0.0.1 --port 8765
```

### Exposed MCP tools (11)

- `get_status(verify_login)` — login mask, cache counts, task counts, installed extras
- `get_up_profile(query)` — UP profile & recent uploads
- `get_dynamics(query, count, page, kind, comments, ocr, include_images)` — space dynamics or single dynamic URL; supports kind filtering (`all/video/image/text/forward/article/live` or Chinese), hot comments, RapidOCR text, and native MCP `ImageContent`
- `get_video_info(ref, page)` — video metadata, subtitles, hot comments, danmaku peaks
- `get_transcript(bvid, page, query, start, end, max_lines)` — search/read subtitles
- `get_video_frame(bvid, time_point, page)` — extract one frame and return MCP `ImageContent`
- `watch_video(ref, page)` — dispatch async watch task and return `task_id`
- `list_watch_tasks(status, query, limit)` — list persisted tasks
- `get_watch_task(task_id)` — task status & cached digest
- `cancel_watch_task(task_id, reason)` — cancel queued/running task
- `list_cached_notes(limit)` — list cached video note records

## CLI (any language / runtime)

```bash
bilibili-eyes-cli status
bilibili-eyes-cli up 546195
bilibili-eyes-cli dynamics 2 --kind 图文 --count 3
bilibili-eyes-cli transcript BV1xx411c7mD --query 关键词
bilibili-eyes-cli frame BV1xx411c7mD 01:30
bilibili-eyes-cli tasks --status succeeded
```

## DSH Bundle (MCP + dedicated sidebar panel)

`dsh-bundle/` is a self-contained DSH bundle (`@local/bilibili-eyes-dsh`) designed for **DSH Web & Desktop** (verified against DSH `0.2.2-rc.3` / Cordis `4.1.0`):

1. **MCP mount**: registers `@deepseek-ai/dsh-mcp-client` (`serverName: bilibili`, `transport: stdio`, `failOnStartupError: false`) so all 11 tools appear as `mcp__bilibili__*`.
2. **Host RPC bridge** (`dsh-bundle/index.js`): uses DSH's authenticated carrier-neutral `ctx.connection.rpc.handle('/bilibili-eyes', ...)` channel to invoke `bilibili-eyes-cli`. No extra HTTP port, no unauthenticated endpoint, no build step or codegen required.
3. **Sidebar panel** (`dsh-bundle/client.js`): registers `sidebar.panellist` + `main` slot with **Overview / Tasks / Dynamics / Cache** tabs. Uses only `require('react')`, `ctx.locale`, and `--dsw-alias-*` theme tokens (works in light/dark themes without importing private DSH Client packages).

Install manually when you choose to enable it in DSH: **Plugins → Add plugin → select `dsh-bundle/`** (this repo does **not** auto-install itself into any profile).

### Note for DSH-based bots

- In DSH desktop/web interactive chats, the model uses `mcp__bilibili__watch_video` + `get_watch_task` (or `get_dynamics(include_images=true)` / `get_video_frame` to inspect pixels directly via `ImageContent`).
- In headless DSH-based IM bots, point your outer gateway at the same `BILIBILI_EYES_DATA_DIR` (or run `bilibili-eyes-mcp --transport streamable-http`) and poll/inject finished `watch_tasks.json` results back into the bot session.
- Optional: set `BILIBILI_SESSDATA` via `${credential:REF}` in DSH MCP config rather than plaintext YAML.

### Known limitations

- `dsh-bundle/client.js` has been syntax-checked and contract-verified against DSH `0.2.2-rc.3` sources (`app.asar`), but has **not** been installed or visually rendered in a live DSH profile (per user request not to install locally).
- Bilibili space dynamics, full comments, and AI subtitles require a valid `SESSDATA` (or `credentials.json`).

## License

MIT
