/**
 * Host half of @local/bilibili-eyes-dsh.
 *
 * Bridges the DSH sidebar panel to the universal Python CLI (`bilibili_eyes_mcp.cli`)
 * through DSH's authenticated carrier-neutral `ctx.connection.rpc.handle(...)`
 * channel (`/bilibili-eyes`), so zero code generation or custom unauthenticated
 * ports are required. Works across DSH web and desktop hosts.
 */
import { spawn } from 'node:child_process'

const CHANNEL = '/bilibili-eyes'
const DEFAULT_TIMEOUT_MS = 30000
const MAX_STDOUT_BYTES = 2 * 1024 * 1024

export const inject = ['connection']

function runCli(config, args, signal) {
  const pythonCmd = String(config?.pythonCommand || process.env.BILIBILI_EYES_PYTHON || 'python3')
  const timeoutMs = Math.max(3000, Math.min(180000, Number(config?.timeoutMs) || DEFAULT_TIMEOUT_MS))
  const fullArgs = ['-m', 'bilibili_eyes_mcp.cli']
  const dataDir = String(config?.dataDir || process.env.BILIBILI_EYES_DATA_DIR || '').trim()
  if (dataDir) fullArgs.push('--data-dir', dataDir)
  fullArgs.push(...args)

  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false

    const env = { ...process.env, PYTHONIOENCODING: 'utf-8' }
    const child = spawn(pythonCmd, fullArgs, { env, stdio: ['ignore', 'pipe', 'pipe'] })

    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onAbort)
      resolve(result)
    }

    const onAbort = () => {
      child.kill()
      finish({ ok: false, error: { code: 'bilibili-eyes/aborted', message: 'Request aborted', details: {} } })
    }

    const timer = setTimeout(() => {
      child.kill()
      finish({
        ok: false,
        error: { code: 'bilibili-eyes/timeout', message: `CLI timed out after ${timeoutMs}ms`, details: {} },
      })
    }, timeoutMs)

    if (signal) {
      if (signal.aborted) return onAbort()
      signal.addEventListener('abort', onAbort, { once: true })
    }

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8')
      if (Buffer.byteLength(stdout, 'utf8') > MAX_STDOUT_BYTES) {
        child.kill()
        finish({
          ok: false,
          error: { code: 'bilibili-eyes/overflow', message: 'CLI output exceeded size limit', details: {} },
        })
      }
    })
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 4096) stderr += chunk.toString('utf8')
    })
    child.on('error', (err) => {
      finish({
        ok: false,
        error: { code: 'bilibili-eyes/spawn', message: `Failed to launch ${pythonCmd}: ${err.message}`, details: {} },
      })
    })
    child.on('close', (code) => {
      const trimmed = stdout.trim()
      if (!trimmed) {
        finish({
          ok: false,
          error: {
            code: 'bilibili-eyes/empty',
            message: stderr.trim() || `CLI exited with code ${code}`,
            details: { exitCode: code },
          },
        })
        return
      }
      try {
        const parsed = JSON.parse(trimmed)
        finish({ ok: true, value: parsed })
      } catch (err) {
        finish({
          ok: false,
          error: {
            code: 'bilibili-eyes/bad-json',
            message: `Invalid JSON from CLI: ${err.message}`,
            details: { stderr: stderr.slice(0, 400) },
          },
        })
      }
    })
  })
}

function asString(value, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback
}

function asInt(value, fallback, min, max) {
  const num = Number.parseInt(String(value ?? ''), 10)
  if (!Number.isFinite(num)) return fallback
  return Math.max(min, Math.min(max, num))
}

/**
 * Activate the Host RPC bridge for the Bilibili Eyes panel.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ pythonCommand?: string, dataDir?: string, timeoutMs?: number }} config
 */
export function apply(ctx, config = {}) {
  const rpc = ctx.connection?.rpc
  if (!rpc || typeof rpc.handle !== 'function') {
    ctx.logger?.warn?.('[bilibili-eyes-dsh] ctx.connection.rpc unavailable; panel backend disabled')
    return
  }

  rpc.handle(CHANNEL, async (method, payload, signal) => {
    const input = payload && typeof payload === 'object' ? payload : {}
    switch (method) {
      case 'status':
        return runCli(config, ['status', ...(input.verifyLogin ? ['--verify-login'] : [])], signal)

      case 'tasks': {
        const args = ['tasks', '--limit', String(asInt(input.limit, 40, 1, 200))]
        const status = asString(input.status)
        const query = asString(input.query)
        if (status) args.push('--status', status)
        if (query) args.push('--query', query)
        return runCli(config, args, signal)
      }

      case 'task': {
        const id = asString(input.taskId)
        if (!id) {
          return { ok: false, error: { code: 'bilibili-eyes/bad-request', message: 'taskId is required', details: {} } }
        }
        return runCli(config, ['task', id], signal)
      }

      case 'cancel': {
        const id = asString(input.taskId)
        if (!id) {
          return { ok: false, error: { code: 'bilibili-eyes/bad-request', message: 'taskId is required', details: {} } }
        }
        const args = ['cancel', id]
        const reason = asString(input.reason)
        if (reason) args.push('--reason', reason)
        return runCli(config, args, signal)
      }

      case 'notes':
        return runCli(config, ['notes', '--limit', String(asInt(input.limit, 40, 1, 200))], signal)

      case 'dynamics': {
        const query = asString(input.query)
        if (!query) {
          return { ok: false, error: { code: 'bilibili-eyes/bad-request', message: 'query is required', details: {} } }
        }
        const args = [
          'dynamics',
          query,
          '--count',
          String(asInt(input.count, 5, 1, 10)),
          '--page',
          String(asInt(input.page, 1, 1, 5)),
          '--kind',
          asString(input.kind, 'all'),
        ]
        if (input.comments === false) args.push('--no-comments')
        if (input.ocr === false) args.push('--no-ocr')
        return runCli(config, args, signal)
      }

      case 'up': {
        const query = asString(input.query)
        if (!query) {
          return { ok: false, error: { code: 'bilibili-eyes/bad-request', message: 'query is required', details: {} } }
        }
        return runCli(config, ['up', query], signal)
      }

      default:
        return {
          ok: false,
          error: { code: 'bilibili-eyes/unknown-method', message: `Unknown method: ${method}`, details: {} },
        }
    }
  })
}
