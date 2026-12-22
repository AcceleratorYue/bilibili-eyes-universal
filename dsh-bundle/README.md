# @local/bilibili-eyes-dsh

DSH bundle that mounts the universal **Bilibili Eyes** MCP server (`@deepseek-ai/dsh-mcp-client`) and adds a dedicated **Bilibili Eyes** sidebar console panel.

## Panel tabs

- **Overview**: Login status (masked), optional capability chips (`core` / `mcp` / `pillow` / `ffmpeg` / `ocr` / `qrcode`), cache counts, task counts, and active `data_dir`.
- **Tasks**: Filter persisted watch tasks (`queued`, `running`, `succeeded`, `failed`, `cancelled`), inspect task status/stage/error/digest note, and cancel queued/running tasks.
- **Dynamics**: Query Bilibili space dynamics or a single dynamic URL with kind filtering, hot comments, and RapidOCR toggles, or look up UP creator profiles and recent uploads.
- **Notes cache**: Browse cached video note records stored in `BILIBILI_EYES_DATA_DIR`.

## Requirements & configuration

- Python `>=3.10` with `bilibili-eyes-universal[mcp]` installed (`[media]` / `[ocr]` optional and lazy-loaded).
- Environment variables (or override in profile `cordis.patch.yml`):
  - `BILIBILI_EYES_PYTHON` (defaults to `python` on Windows, `python3` elsewhere)
  - `BILIBILI_EYES_DATA_DIR` (defaults to `~/.bilibili-eyes`)
  - `BILIBILI_SESSDATA` (optional; required for dynamics, full comments, and AI subtitles; never returned or logged)

## Data & limitations

- Requests hit public Bilibili APIs through the local Python CLI (`bilibili_eyes_mcp.cli`) and MCP server (`bilibili_eyes_mcp.server`).
- Panel RPC uses DSH's authenticated `ctx.connection.rpc` channel (`/bilibili-eyes`).
- This bundle is shipped in-repo as a ready-to-install local directory (`Plugins -> Add plugin`).
