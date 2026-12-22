/**
 * Browser half of @local/bilibili-eyes-dsh.
 *
 * Registers a dedicated sidebar navigation entry (`sidebar.panellist`) and
 * matching central view (`main` keyed by `bilibili-eyes`). Uses only React
 * from the host module loader, locale dictionaries via `ctx.locale`, and
 * verified `--dsw-alias-*` theme tokens so light/dark modes stay consistent.
 */
window.__ModuleLoader__.load({
  id: '@local/bilibili-eyes-dsh',
  factory(require) {
    const React = require('react')
    const { createElement: h, useCallback, useEffect, useState } = React

    const PANEL_ID = 'bilibili-eyes'
    const CHANNEL = '/bilibili-eyes'
    const LOCALE_NS = 'bilibiliEyes.panel'

    const DICTS = {
      zh: {
        panel: 'B站之眼',
        title: 'B站之眼控制台',
        subtitle: '查看登录态、能力模块、后台观看任务、缓存笔记与快速读动态。',
        refresh: '刷新',
        verifyLogin: '校验登录态',
        tabOverview: '概览',
        tabTasks: '任务',
        tabDynamics: '读动态',
        tabCache: '笔记缓存',
        loading: '正在读取…',
        emptyTasks: '暂无观看任务记录',
        emptyNotes: '暂无缓存笔记',
        loginOk: '已登录',
        loginGuest: '游客模式',
        dataDir: '数据目录',
        capabilities: '可选能力',
        cacheStats: '缓存统计',
        taskStats: '任务计数',
        filterAll: '全部',
        filterRunning: '进行中',
        filterSucceeded: '已完成',
        filterFailed: '失败',
        filterCancelled: '已取消',
        cancel: '取消',
        detail: '详情',
        close: '关闭',
        queryPlaceholder: '输入 UP 名 / UID / 空间链接 / 动态链接',
        fetchDynamics: '读取动态',
        fetchUp: '查询 UP',
        includeComments: '附带热评',
        includeOcr: '图片 OCR',
        kindAll: '全部类型',
        kindVideo: '视频',
        kindImage: '图文',
        kindText: '文字',
        kindForward: '转发',
        kindArticle: '专栏',
        kindLive: '直播',
        rpcMissing: '当前宿主未暴露连接 RPC 通道',
        statusNote: '状态',
        stageLabel: '阶段',
        resultTitle: '查询结果',
        noNote: '这条任务尚未保存摘要笔记。',
      },
      en: {
        panel: 'Bilibili Eyes',
        title: 'Bilibili Eyes console',
        subtitle: 'Inspect login status, optional capabilities, watch tasks, cached notes, and quick dynamics.',
        refresh: 'Refresh',
        verifyLogin: 'Verify login',
        tabOverview: 'Overview',
        tabTasks: 'Tasks',
        tabDynamics: 'Dynamics',
        tabCache: 'Cache',
        loading: 'Loading…',
        emptyTasks: 'No watch tasks recorded',
        emptyNotes: 'No cached notes yet',
        loginOk: 'Logged in',
        loginGuest: 'Guest mode',
        dataDir: 'Data directory',
        capabilities: 'Optional capabilities',
        cacheStats: 'Cache stats',
        taskStats: 'Task counts',
        filterAll: 'All',
        filterRunning: 'Active',
        filterSucceeded: 'Succeeded',
        filterFailed: 'Failed',
        filterCancelled: 'Cancelled',
        cancel: 'Cancel',
        detail: 'Details',
        close: 'Close',
        queryPlaceholder: 'UP name, UID, space URL, or dynamic URL',
        fetchDynamics: 'Read dynamics',
        fetchUp: 'Look up UP',
        includeComments: 'Comments',
        includeOcr: 'Image OCR',
        kindAll: 'All kinds',
        kindVideo: 'Video',
        kindImage: 'Image',
        kindText: 'Text',
        kindForward: 'Forward',
        kindArticle: 'Article',
        kindLive: 'Live',
        rpcMissing: 'Host connection RPC channel is unavailable',
        statusNote: 'Status',
        stageLabel: 'Stage',
        resultTitle: 'Result',
        noNote: 'No digest note stored for this task.',
      },
    }

    const STATUS_BADGE = {
      queued: { label: '排队中', color: 'var(--dsw-alias-state-business-primary)' },
      running: { label: '观看中', color: 'var(--dsw-alias-brand-primary)' },
      succeeded: { label: '已完成', color: 'var(--dsw-alias-state-success-primary)' },
      failed: { label: '失败', color: 'var(--dsw-alias-state-error-primary)' },
      cancelled: { label: '已取消', color: 'var(--dsw-alias-label-secondary)' },
      interrupted: { label: '已中断', color: 'var(--dsw-alias-state-error-primary)' },
      rejected: { label: '已拒收', color: 'var(--dsw-alias-state-error-primary)' },
    }

    function PanelIcon({ size }) {
      const s = Number(size) || 18
      return h(
        'svg',
        {
          width: s,
          height: s,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        h('rect', { x: 3, y: 6.5, width: 18, height: 12.5, rx: 3.5 }),
        h('path', { d: 'M8.5 3.5 11 6.5M15.5 3.5 13 6.5' }),
        h('circle', { cx: 12, cy: 12.75, r: 2.6 }),
      )
    }

    const STYLES = `
.be-page {
  box-sizing: border-box;
  height: 100%;
  overflow-y: auto;
  padding: 24px clamp(20px, 4vw, 44px) 40px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
}
.be-inner { max-width: 1020px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
.be-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.be-title { margin: 0; font-size: 20px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.be-sub { margin: 4px 0 0; font-size: 13px; color: var(--dsw-alias-label-secondary); }
.be-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.be-tabs { display: flex; gap: 6px; border-bottom: 1px solid var(--dsw-alias-border-l2); padding-bottom: 8px; flex-wrap: wrap; }
.be-tab {
  appearance: none; border: 1px solid transparent; background: transparent; cursor: pointer;
  color: var(--dsw-alias-label-secondary); padding: 6px 12px; border-radius: 8px; font-size: 13px;
}
.be-tab[data-active="true"] {
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-border-l2); font-weight: 600;
}
.be-card {
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 12px; padding: 16px; display: flex; flex-direction: column; gap: 10px;
}
.be-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; }
.be-kpi-label { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.be-kpi-val { font-size: 18px; font-weight: 600; color: var(--dsw-alias-label-primary); margin-top: 2px; }
.be-btn {
  appearance: none; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 12px; font-size: 13px; cursor: pointer;
}
.be-btn-primary {
  background: var(--dsw-alias-button-primary-fill); border-color: transparent; color: var(--dsw-alias-brand-primary-invert, #fff);
}
.be-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.be-input, .be-select {
  background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 7px 10px; font-size: 13px;
}
.be-input { flex: 1 1 240px; min-width: 180px; }
.be-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.be-err {
  padding: 10px 12px; border-radius: 8px; font-size: 13px;
  border: 1px solid var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary);
  background: var(--dsw-alias-bg-layer-1);
}
.be-chip {
  display: inline-flex; align-items: center; gap: 4px; font-size: 12px; padding: 2px 8px;
  border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
}
.be-table-wrap { overflow-x: auto; }
.be-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.be-table th, .be-table td {
  text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); vertical-align: top;
}
.be-table th { color: var(--dsw-alias-label-tertiary); font-weight: 500; }
.be-pre {
  margin: 0; white-space: pre-wrap; word-break: break-word; font-size: 13px; line-height: 1.55;
  background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px; padding: 12px; color: var(--dsw-alias-label-primary);
}
.be-muted { color: var(--dsw-alias-label-secondary); font-size: 13px; }
.be-mono { font-family: var(--dsh-font-family-code, ui-monospace, monospace); font-size: 12px; word-break: break-all; }
`

    function formatTime(ts) {
      const n = Number(ts || 0)
      if (!n) return '—'
      try {
        return new Date(n * 1000).toLocaleString()
      } catch {
        return String(ts)
      }
    }

    function createPanel(ctx) {
      const t = ctx.locale?.bind ? ctx.locale.bind(LOCALE_NS) : (k) => DICTS.zh[k] || k

      async function callHost(method, payload = {}) {
        const rpc = ctx.connection?.rpc
        if (!rpc || typeof rpc.call !== 'function') {
          return { ok: false, error: { message: t('rpcMissing') } }
        }
        try {
          return await rpc.call(CHANNEL, method, payload)
        } catch (err) {
          return { ok: false, error: { message: err instanceof Error ? err.message : String(err) } }
        }
      }

      return function BilibiliEyesPanel() {
        const [tab, setTab] = useState('overview')
        const [busy, setBusy] = useState(false)
        const [error, setError] = useState('')
        const [status, setStatus] = useState(null)
        const [tasks, setTasks] = useState([])
        const [taskFilter, setTaskFilter] = useState('')
        const [selectedTask, setSelectedTask] = useState(null)
        const [notes, setNotes] = useState([])
        const [query, setQuery] = useState('')
        const [kind, setKind] = useState('all')
        const [withComments, setWithComments] = useState(true)
        const [withOcr, setWithOcr] = useState(true)
        const [queryResult, setQueryResult] = useState('')

        const loadStatus = useCallback(async (verifyLogin = false) => {
          setBusy(true)
          setError('')
          const res = await callHost('status', { verifyLogin })
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || 'Status failed')
            return
          }
          setStatus(res.value)
        }, [])

        const loadTasks = useCallback(async (filter = taskFilter) => {
          setBusy(true)
          setError('')
          const res = await callHost('tasks', { status: filter, limit: 50 })
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || 'Tasks failed')
            return
          }
          setTasks(Array.isArray(res.value?.rows) ? res.value.rows : [])
        }, [taskFilter])

        const loadNotes = useCallback(async () => {
          setBusy(true)
          setError('')
          const res = await callHost('notes', { limit: 50 })
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || 'Notes failed')
            return
          }
          setNotes(Array.isArray(res.value?.notes) ? res.value.notes : [])
        }, [])

        useEffect(() => {
          if (tab === 'overview') void loadStatus(false)
          else if (tab === 'tasks') void loadTasks(taskFilter)
          else if (tab === 'cache') void loadNotes()
        }, [tab, taskFilter, loadStatus, loadTasks, loadNotes])

        const onInspectTask = async (taskId) => {
          setBusy(true)
          const res = await callHost('task', { taskId })
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || 'Load task failed')
            return
          }
          setSelectedTask(res.value)
        }

        const onCancelTask = async (taskId) => {
          setBusy(true)
          const res = await callHost('cancel', { taskId, reason: 'cancelled_from_dsh_panel' })
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || 'Cancel failed')
            return
          }
          await loadTasks(taskFilter)
        }

        const onRunDynamics = async () => {
          if (!query.trim()) return
          setBusy(true)
          setError('')
          const res = await callHost('dynamics', {
            query: query.trim(),
            kind,
            comments: withComments,
            ocr: withOcr,
            count: 5,
            page: 1,
          })
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || 'Dynamics failed')
            return
          }
          if (!res.value?.ok) {
            setQueryResult(JSON.stringify(res.value, null, 2))
            return
          }
          setQueryResult(res.value.digest || JSON.stringify(res.value, null, 2))
        }

        const onRunUp = async () => {
          if (!query.trim()) return
          setBusy(true)
          setError('')
          const res = await callHost('up', { query: query.trim() })
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || 'UP query failed')
            return
          }
          setQueryResult(JSON.stringify(res.value, null, 2))
        }

        const renderOverview = () => {
          const login = status?.login || {}
          const cache = status?.cache || {}
          const counts = status?.tasks || {}
          const caps = status?.capabilities || {}
          return h(
            'div',
            { className: 'be-inner' },
            h(
              'div',
              { className: 'be-grid' },
              h(
                'div',
                { className: 'be-card' },
                h('span', { className: 'be-kpi-label' }, t('statusNote')),
                h('span', { className: 'be-kpi-val' }, login.logged_in ? t('loginOk') : t('loginGuest')),
                h('span', { className: 'be-muted' }, login.uname ? `${login.uname} (UID ${login.uid})` : (login.source || '—')),
              ),
              h(
                'div',
                { className: 'be-card' },
                h('span', { className: 'be-kpi-label' }, t('cacheStats')),
                h('span', { className: 'be-kpi-val' }, `${cache.notes ?? 0} / ${cache.transcripts ?? 0} / ${cache.dynamics ?? 0}`),
                h('span', { className: 'be-muted' }, '笔记 / 字幕原文 / 动态页'),
              ),
              h(
                'div',
                { className: 'be-card' },
                h('span', { className: 'be-kpi-label' }, t('taskStats')),
                h('span', { className: 'be-kpi-val' }, String(counts.total ?? 0)),
                h('span', { className: 'be-muted' }, `进行中 ${(counts.queued || 0) + (counts.running || 0)} · 已完成 ${counts.succeeded || 0}`),
              ),
            ),
            h(
              'div',
              { className: 'be-card' },
              h('span', { className: 'be-kpi-label' }, t('capabilities')),
              h(
                'div',
                { className: 'be-row' },
                ...Object.entries(caps).map(([name, ok]) =>
                  h(
                    'span',
                    {
                      key: name,
                      className: 'be-chip',
                      style: {
                        color: ok ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-label-tertiary)',
                      },
                    },
                    `${ok ? '✓' : '○'} ${name}`,
                  ),
                ),
              ),
            ),
            h(
              'div',
              { className: 'be-card' },
              h('span', { className: 'be-kpi-label' }, t('dataDir')),
              h('span', { className: 'be-mono' }, status?.data_dir || '—'),
            ),
          )
        }

        const renderTasks = () =>
          h(
            'div',
            { className: 'be-inner' },
            h(
              'div',
              { className: 'be-row' },
              ...[
                ['', t('filterAll')],
                ['queued,running', t('filterRunning')],
                ['succeeded', t('filterSucceeded')],
                ['failed,interrupted,rejected', t('filterFailed')],
                ['cancelled', t('filterCancelled')],
              ].map(([val, label]) =>
                h(
                  'button',
                  {
                    key: val || 'all',
                    type: 'button',
                    className: val === taskFilter ? 'be-btn be-btn-primary' : 'be-btn',
                    onClick: () => setTaskFilter(val),
                  },
                  label,
                ),
              ),
            ),
            h(
              'div',
              { className: 'be-card be-table-wrap' },
              !tasks.length
                ? h('div', { className: 'be-muted' }, busy ? t('loading') : t('emptyTasks'))
                : h(
                    'table',
                    { className: 'be-table' },
                    h(
                      'thead',
                      null,
                      h(
                        'tr',
                        null,
                        h('th', null, t('statusNote')),
                        h('th', null, '任务 / BV'),
                        h('th', null, t('stageLabel')),
                        h('th', null, '时间'),
                        h('th', null, '操作'),
                      ),
                    ),
                    h(
                      'tbody',
                      null,
                      ...tasks.map((row) => {
                        const badge = STATUS_BADGE[row.status] || { label: row.status || '—', color: 'var(--dsw-alias-label-secondary)' }
                        const active = row.status === 'queued' || row.status === 'running'
                        return h(
                          'tr',
                          { key: row.task_id },
                          h('td', { style: { color: badge.color, fontWeight: 600 } }, badge.label),
                          h('td', null, row.title || row.bvid || row.label || row.task_id),
                          h('td', null, row.progress || row.stage || '—'),
                          h('td', null, formatTime(row.created)),
                          h(
                            'td',
                            null,
                            h(
                              'div',
                              { className: 'be-row' },
                              h('button', { type: 'button', className: 'be-btn', onClick: () => onInspectTask(row.task_id) }, t('detail')),
                              active
                                ? h('button', { type: 'button', className: 'be-btn', onClick: () => onCancelTask(row.task_id) }, t('cancel'))
                                : null,
                            ),
                          ),
                        )
                      }),
                    ),
                  ),
            ),
            selectedTask
              ? h(
                  'div',
                  { className: 'be-card' },
                  h(
                    'div',
                    { className: 'be-head' },
                    h('strong', null, selectedTask.task?.title || selectedTask.task?.task_id || ''),
                    h('button', { type: 'button', className: 'be-btn', onClick: () => setSelectedTask(null) }, t('close')),
                  ),
                  h('pre', { className: 'be-pre' }, selectedTask.note || t('noNote')),
                )
              : null,
          )

        const renderDynamics = () =>
          h(
            'div',
            { className: 'be-inner' },
            h(
              'div',
              { className: 'be-card' },
              h(
                'div',
                { className: 'be-row' },
                h('input', {
                  type: 'text',
                  className: 'be-input',
                  value: query,
                  placeholder: t('queryPlaceholder'),
                  onChange: (ev) => setQuery(ev.target.value),
                }),
                h(
                  'select',
                  {
                    className: 'be-select',
                    value: kind,
                    onChange: (ev) => setKind(ev.target.value),
                  },
                  h('option', { value: 'all' }, t('kindAll')),
                  h('option', { value: 'video' }, t('kindVideo')),
                  h('option', { value: 'image' }, t('kindImage')),
                  h('option', { value: 'text' }, t('kindText')),
                  h('option', { value: 'forward' }, t('kindForward')),
                  h('option', { value: 'article' }, t('kindArticle')),
                  h('option', { value: 'live' }, t('kindLive')),
                ),
                h('button', { type: 'button', className: 'be-btn be-btn-primary', disabled: busy, onClick: onRunDynamics }, t('fetchDynamics')),
                h('button', { type: 'button', className: 'be-btn', disabled: busy, onClick: onRunUp }, t('fetchUp')),
              ),
              h(
                'div',
                { className: 'be-row' },
                h(
                  'label',
                  { className: 'be-muted' },
                  h('input', { type: 'checkbox', checked: withComments, onChange: (ev) => setWithComments(ev.target.checked) }),
                  ' ',
                  t('includeComments'),
                ),
                h(
                  'label',
                  { className: 'be-muted' },
                  h('input', { type: 'checkbox', checked: withOcr, onChange: (ev) => setWithOcr(ev.target.checked) }),
                  ' ',
                  t('includeOcr'),
                ),
              ),
            ),
            queryResult
              ? h('div', { className: 'be-card' }, h('strong', null, t('resultTitle')), h('pre', { className: 'be-pre' }, queryResult))
              : null,
          )

        const renderCache = () =>
          h(
            'div',
            { className: 'be-card be-table-wrap' },
            !notes.length
              ? h('div', { className: 'be-muted' }, busy ? t('loading') : t('emptyNotes'))
              : h(
                  'table',
                  { className: 'be-table' },
                  h('thead', null, h('tr', null, h('th', null, 'BV'), h('th', null, '标题'), h('th', null, 'UP'), h('th', null, '更新时间'))),
                  h(
                    'tbody',
                    null,
                    ...notes.map((n) =>
                      h(
                        'tr',
                        { key: n.filename || `${n.bvid}_p${n.page}` },
                        h('td', { className: 'be-mono' }, `${n.bvid} P${n.page}`),
                        h('td', null, n.meta?.title || '—'),
                        h('td', null, n.meta?.up_name || '—'),
                        h('td', null, formatTime(n.created)),
                      ),
                    ),
                  ),
                ),
          )

        return h(
          'div',
          { className: 'be-page' },
          h('style', null, STYLES),
          h(
            'div',
            { className: 'be-inner' },
            h(
              'div',
              { className: 'be-head' },
              h('div', null, h('h1', { className: 'be-title' }, t('title')), h('p', { className: 'be-sub' }, t('subtitle'))),
              h(
                'div',
                { className: 'be-actions' },
                tab === 'overview'
                  ? h('button', { type: 'button', className: 'be-btn', disabled: busy, onClick: () => loadStatus(true) }, t('verifyLogin'))
                  : null,
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'be-btn',
                    disabled: busy,
                    onClick: () => {
                      if (tab === 'overview') void loadStatus(false)
                      else if (tab === 'tasks') void loadTasks(taskFilter)
                      else if (tab === 'cache') void loadNotes()
                    },
                  },
                  busy ? t('loading') : t('refresh'),
                ),
              ),
            ),
            error ? h('div', { className: 'be-err', role: 'alert' }, error) : null,
            h(
              'div',
              { className: 'be-tabs', role: 'tablist' },
              ...[
                ['overview', t('tabOverview')],
                ['tasks', t('tabTasks')],
                ['dynamics', t('tabDynamics')],
                ['cache', t('tabCache')],
              ].map(([id, label]) =>
                h(
                  'button',
                  {
                    key: id,
                    type: 'button',
                    role: 'tab',
                    className: 'be-tab',
                    'aria-selected': tab === id,
                    'data-active': tab === id ? 'true' : 'false',
                    onClick: () => setTab(id),
                  },
                  label,
                ),
              ),
            ),
            tab === 'overview' ? renderOverview() : null,
            tab === 'tasks' ? renderTasks() : null,
            tab === 'dynamics' ? renderDynamics() : null,
            tab === 'cache' ? renderCache() : null,
          ),
        )
      }
    }

    return {
      inject: ['slots', 'locale', 'connection'],
      apply(ctx) {
        const disposeLocale = ctx.locale.register(LOCALE_NS, DICTS)
        ctx.effect(() => disposeLocale, 'bilibili-eyes-dsh: locale')
        const t = ctx.locale.bind(LOCALE_NS)
        const Panel = createPanel(ctx)

        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: PANEL_ID, locale: LOCALE_NS }, Panel),
        )
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 30,
              locale: LOCALE_NS,
              label: () => t('panel'),
            },
            PanelIcon,
          ),
        )
      },
    }
  },
})
