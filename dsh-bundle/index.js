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
const KILL_GRACE_MS = 1500

export const inject = ['connection']

function redactSecrets(text) {
  let out = String(text || '')
  const secrets = [
    process.env.BILIBILI_SESSDATA,
    process.env.BILIBILI_EYES_SESSDATA,
  ].filter((value) => typeof value === 'string' && value.length >= 6)
  for (const secret of secrets) {
    out = out.split(secret).join('[REDACTED]')
  }
  out = out.replace(/(SESSDATA=)[^;\s&]+/gi, '$1[REDACTED]')
  return out
}

function defaultPythonCommand() {
  return process.env.BILIBILI_EYES_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
}

function terminateChild(child) {
  if (!child || child.killed || child.exitCode !== null) return
  try {
    child.kill()
  } catch {
    return
  }
  const forceTimer = setTimeout(() => {
    if (child.exitCode === null) {
      try {
        child.kill('SIGKILL')
      } catch {
        // Ignore already-exited child.
      }
    }
  }, KILL_GRACE_MS)
  if (typeof forceTimer.unref === 'function') forceTimer.unref()
  child.once('close', () => clearTimeout(forceTimer))
}

function runCli(config, args, signal, activeControllers) {
  const pythonCmd = String(config?.pythonCommand || defaultPythonCommand())
  const timeoutMs = Math.max(3000, Math.min(180000, Number(config?.timeoutMs) || DEFAULT_TIMEOUT_MS))
  const fullArgs = ['-m', 'bilibili_eyes_mcp.cli']
  const dataDir = String(config?.dataDir || process.env.BILIBILI_EYES_DATA_DIR || '').trim()
  if (dataDir) fullArgs.push(`--data-dir=${dataDir}`)
  fullArgs.push(...args)

  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    const localController = new AbortController()
    activeControllers.add(localController)

    const env = { ...process.env, PYTHONIOENCODING: 'utf-8' }
    const child = spawn(pythonCmd, fullArgs, { env, stdio: ['ignore', 'pipe', 'pipe'] })

    const cleanup = () => {
      activeControllers.delete(localController)
      clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onExternalAbort)
      localController.signal.removeEventListener('abort', onLocalAbort)
    }

    const finish = (result) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(result)
    }

    const onLocalAbort = () => {
      terminateChild(child)
      finish({ ok: false, error: { code: 'bilibili-eyes/aborted', message: 'Request aborted', details: {} } })
    }

    const onExternalAbort = () => {
      localController.abort()
    }

    const timer = setTimeout(() => {
      terminateChild(child)
      finish({
        ok: false,
        error: { code: 'bilibili-eyes/timeout', message: `CLI timed out after ${timeoutMs}ms`, details: {} },
      })
    }, timeoutMs)

    if (signal) {
      if (signal.aborted) {
        onExternalAbort()
      } else {
        signal.addEventListener('abort', onExternalAbort, { once: true })
      }
    }
    localController.signal.addEventListener('abort', onLocalAbort, { once: true })
    if (localController.signal.aborted) return

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8')
      if (Buffer.byteLength(stdout, 'utf8') > MAX_STDOUT_BYTES) {
        terminateChild(child)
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
        error: {
          code: 'bilibili-eyes/spawn',
          message: redactSecrets(`Failed to launch ${pythonCmd}: ${err.message}`),
          details: {},
        },
      })
    })
    child.on('close', (code) => {
      const trimmed = stdout.trim()
      if (!trimmed) {
        finish({
          ok: false,
          error: {
            code: 'bilibili-eyes/empty',
            message: redactSecrets(stderr.trim()) || `CLI exited with code ${code}`,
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
            message: redactSecrets(`Invalid JSON from CLI: ${err.message}`),
            details: { stderr: redactSecrets(stderr).slice(0, 400) },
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

  const activeControllers = new Set()
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => {
      for (const controller of Array.from(activeControllers)) {
        controller.abort()
      }
      activeControllers.clear()
    }, 'bilibili-eyes-dsh: active cli subprocesses')
  }

  rpc.handle(CHANNEL, async (method, payload, signal) => {
    const input = payload && typeof payload === 'object' ? payload : {}
    switch (method) {
      case 'status':
        return runCli(
          config,
          ['status', ...(input.verifyLogin ? ['--verify-login'] : [])],
          signal,
          activeControllers,
        )

      case 'tasks': {
        const args = ['tasks', `--limit=${asInt(input.limit, 40, 1, 200)}`]
        const status = asString(input.status)
        const query = asString(input.query)
        if (status) args.push(`--status=${status}`)
        if (query) args.push(`--query=${query}`)
        return runCli(config, args, signal, activeControllers)
      }

      case 'task': {
        const id = asString(input.taskId)
        if (!id) {
          return { ok: false, error: { code: 'bilibili-eyes/bad-request', message: 'taskId is required', details: {} } }
        }
        return runCli(config, ['task', '--', id], signal, activeControllers)
      }

      case 'cancel': {
        const id = asString(input.taskId)
        if (!id) {
          return { ok: false, error: { code: 'bilibili-eyes/bad-request', message: 'taskId is required', details: {} } }
        }
        const args = ['cancel']
        const reason = asString(input.reason)
        if (reason) args.push(`--reason=${reason}`)
        args.push('--', id)
        return runCli(config, args, signal, activeControllers)
      }

      case 'notes':
        return runCli(config, ['notes', `--limit=${asInt(input.limit, 40, 1, 200)}`], signal, activeControllers)

      case 'dynamics': {
        const query = asString(input.query)
        if (!query) {
          return { ok: false, error: { code: 'bilibili-eyes/bad-request', message: 'query is required', details: {} } }
        }
        const args = [
          'dynamics',
          `--count=${asInt(input.count, 5, 1, 10)}`,
          `--page=${asInt(input.page, 1, 1, 5)}`,
          `--kind=${asString(input.kind, 'all')}`,
        ]
        if (input.comments === false) args.push('--no-comments')
        if (input.ocr === false) args.push('--no-ocr')
        args.push('--', query)
        return runCli(config, args, signal, activeControllers)
      }

      case 'up': {
        const query = asString(input.query)
        if (!query) {
          return { ok: false, error: { code: 'bilibili-eyes/bad-request', message: 'query is required', details: {} } }
        }
        return runCli(config, ['up', '--', query], signal, activeControllers)
      }

      default:
        return {
          ok: false,
          error: { code: 'bilibili-eyes/unknown-method', message: `Unknown method: ${method}`, details: {} },
        }
    }
  })
}
