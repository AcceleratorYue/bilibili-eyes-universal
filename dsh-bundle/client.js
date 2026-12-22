/**
 * Browser half of @local/bilibili-eyes-dsh.
 *
 * Registers a dedicated sidebar navigation entry (`sidebar.panellist`) and
 * matching central view (`main` keyed by `bilibili-eyes`). Uses only React
 * from the host module loader, reactive locale dictionaries via `ctx.locale`
 * and slot-injected `t`, and verified `--dsw-alias-*` / `--ds-font-family-*`
 * theme tokens so light/dark modes stay consistent.
 */
window.__ModuleLoader__.load({
  id: '@local/bilibili-eyes-dsh',
  factory(require) {
    const React = require('react')
    const { createElement: h, useCallback, useEffect, useRef, useState } = React

    const PANEL_ID = 'bilibili-eyes'
    const CHANNEL = '/bilibili-eyes'
    const LOCALE_NS = 'bilibiliEyes.panel'
    const TAB_IDS = ['overview', 'tasks', 'dynamics', 'cache']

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
        emptyCaps: '未检测到能力信息',
        loginOk: '已登录',
        loginGuest: '游客模式',
        dataDir: '数据目录',
        capabilities: '可选能力',
        cacheStats: '缓存统计',
        cacheBreakdown: '笔记 / 字幕原文 / 动态页',
        taskStats: '任务计数',
        taskBreakdownPrefix: '进行中',
        taskBreakdownDone: '已完成',
        filterAll: '全部',
        filterRunning: '进行中',
        filterSucceeded: '已完成',
        filterFailed: '失败',
        filterCancelled: '已取消',
        colStatus: '状态',
        colTask: '任务 / BV',
        colStage: '阶段',
        colTime: '时间',
        colActions: '操作',
        colTitle: '标题',
        colUpdated: '更新时间',
        cancel: '取消',
        cancelledNotice: '已取消任务',
        detail: '详情',
        close: '关闭',
        queryPlaceholder: '输入 UP 名 / UID / 空间链接 / 动态链接',
        queryAria: 'UP 主名称、UID、空间链接或动态链接',
        kindAria: '动态类型筛选',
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
        statusFailed: '读取状态失败',
        tasksFailed: '读取任务列表失败',
        taskDetailFailed: '读取任务详情失败',
        cancelFailed: '取消任务失败',
        notesFailed: '读取缓存笔记失败',
        dynamicsFailed: '读取动态失败',
        upFailed: '查询 UP 主失败',
        statusNote: '状态',
        stageLabel: '阶段',
        errorLabel: '错误',
        reasonLabel: '原因',
        resultTitle: '查询结果',
        noNote: '这条任务尚未保存摘要笔记。',
        upFans: '粉丝',
        upLevel: '等级',
        upArchives: '投稿',
        upRecent: '近期投稿',
        upNoSign: '暂无签名',
        candidatesTitle: '找到多个可能的 UP 主，点选后填入 UID：',
        rawJsonLabel: '原始返回（JSON）',
        stQueued: '排队中',
        stRunning: '观看中',
        stSucceeded: '已完成',
        stFailed: '失败',
        stCancelled: '已取消',
        stInterrupted: '已中断',
        stRejected: '已拒收',
        stDuplicate: '重复',
        dateLocale: 'zh-CN',
        sourceCredentials: '本地凭据',
        sourceEnv: '环境变量',
        sourceGuest: '游客',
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
        tabCache: 'Notes cache',
        loading: 'Loading…',
        emptyTasks: 'No watch tasks recorded',
        emptyNotes: 'No cached notes yet',
        emptyCaps: 'No capability info reported',
        loginOk: 'Logged in',
        loginGuest: 'Guest mode',
        dataDir: 'Data directory',
        capabilities: 'Optional capabilities',
        cacheStats: 'Cache stats',
        cacheBreakdown: 'Notes / Transcripts / Dynamic pages',
        taskStats: 'Task counts',
        taskBreakdownPrefix: 'Active',
        taskBreakdownDone: 'Succeeded',
        filterAll: 'All',
        filterRunning: 'Active',
        filterSucceeded: 'Succeeded',
        filterFailed: 'Failed',
        filterCancelled: 'Cancelled',
        colStatus: 'Status',
        colTask: 'Task / BV',
        colStage: 'Stage',
        colTime: 'Created',
        colActions: 'Actions',
        colTitle: 'Title',
        colUpdated: 'Updated',
        cancel: 'Cancel',
        cancelledNotice: 'Cancelled task',
        detail: 'Details',
        close: 'Close',
        queryPlaceholder: 'UP name, UID, space URL, or dynamic URL',
        queryAria: 'UP creator name, UID, space URL, or dynamic URL',
        kindAria: 'Dynamic kind filter',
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
        statusFailed: 'Failed to load status',
        tasksFailed: 'Failed to load tasks',
        taskDetailFailed: 'Failed to load task details',
        cancelFailed: 'Failed to cancel task',
        notesFailed: 'Failed to load cached notes',
        dynamicsFailed: 'Failed to load dynamics',
        upFailed: 'Failed to look up UP profile',
        statusNote: 'Status',
        stageLabel: 'Stage',
        errorLabel: 'Error',
        reasonLabel: 'Reason',
        resultTitle: 'Result',
        noNote: 'No digest note stored for this task.',
        upFans: 'Followers',
        upLevel: 'Level',
        upArchives: 'Uploads',
        upRecent: 'Recent uploads',
        upNoSign: 'No bio',
        candidatesTitle: 'Multiple UP creators matched. Select one to fill its UID:',
        rawJsonLabel: 'Raw JSON',
        stQueued: 'Queued',
        stRunning: 'Running',
        stSucceeded: 'Succeeded',
        stFailed: 'Failed',
        stCancelled: 'Cancelled',
        stInterrupted: 'Interrupted',
        stRejected: 'Rejected',
        stDuplicate: 'Duplicate',
        dateLocale: 'en-US',
        sourceCredentials: 'credentials.json',
        sourceEnv: 'env',
        sourceGuest: 'guest',
      },
    }

    const STATUS_META = {
      queued: { key: 'stQueued', color: 'var(--dsw-alias-state-business-primary)' },
      running: { key: 'stRunning', color: 'var(--dsw-alias-state-business-primary)' },
      succeeded: { key: 'stSucceeded', color: 'var(--dsw-alias-state-success-primary)' },
      failed: { key: 'stFailed', color: 'var(--dsw-alias-state-error-primary)' },
      cancelled: { key: 'stCancelled', color: 'var(--dsw-alias-label-secondary)' },
      interrupted: { key: 'stInterrupted', color: 'var(--dsw-alias-state-error-primary)' },
      rejected: { key: 'stRejected', color: 'var(--dsw-alias-state-error-primary)' },
      duplicate: { key: 'stDuplicate', color: 'var(--dsw-alias-label-secondary)' },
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
@media (max-width: 767px) {
  .be-page { padding: 16px 16px 32px; }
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
.be-panel { display: flex; flex-direction: column; gap: 16px; }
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
  background: var(--dsw-alias-button-primary-fill);
  border-color: transparent;
  color: var(--dsw-alias-label-primary-foreground);
}
.be-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.be-input, .be-select {
  background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 7px 10px; font-size: 13px;
}
@media (pointer: coarse) {
  .be-input, .be-select { font-size: 16px; }
}
.be-input { flex: 1 1 240px; min-width: 180px; }
.be-tab:focus-visible, .be-btn:focus-visible, .be-input:focus-visible, .be-select:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.be-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.be-err {
  padding: 10px 12px; border-radius: 8px; font-size: 13px;
  border: 1px solid var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary);
  background: var(--dsw-alias-bg-layer-1);
}
.be-notice {
  padding: 8px 12px; border-radius: 8px; font-size: 13px;
  border: 1px solid var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary);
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
.be-list { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
.be-muted { color: var(--dsw-alias-label-secondary); font-size: 13px; }
.be-mono { font-family: var(--ds-font-family-code, var(--dsh-font-family-code-default)); font-size: 12px; word-break: break-all; }
.be-details summary { cursor: pointer; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
`

    function formatTime(ts, localeTag) {
      const n = Number(ts || 0)
      if (!n) return '—'
      try {
        return new Date(n * 1000).toLocaleString(localeTag || 'en-US')
      } catch {
        return String(ts)
      }
    }

    function createPanel(ctx) {
      const fallbackTranslate = ctx.locale?.bind ? ctx.locale.bind(LOCALE_NS) : (k) => DICTS.en[k] || k

      async function callHost(method, payload = {}, signal) {
        const rpc = ctx.connection?.rpc
        if (!rpc || typeof rpc.call !== 'function') {
          return { ok: false, error: { code: 'no-rpc', message: fallbackTranslate('rpcMissing') } }
        }
        try {
          return await rpc.call(CHANNEL, method, payload, signal)
        } catch (err) {
          return { ok: false, error: { message: err instanceof Error ? err.message : String(err) } }
        }
      }

      return function BilibiliEyesPanel(props) {
        const t = typeof props?.t === 'function' ? props.t : fallbackTranslate
        const [tab, setTab] = useState('overview')
        const [busy, setBusy] = useState(false)
        const [error, setError] = useState('')
        const [notice, setNotice] = useState('')
        const [status, setStatus] = useState(null)
        const [tasks, setTasks] = useState([])
        const [taskFilter, setTaskFilter] = useState('')
        const [selectedTask, setSelectedTask] = useState(null)
        const [notes, setNotes] = useState([])
        const [query, setQuery] = useState('')
        const [kind, setKind] = useState('all')
        const [withComments, setWithComments] = useState(true)
        const [withOcr, setWithOcr] = useState(true)
        const [queryView, setQueryView] = useState(null)

        const reqSeqRef = useRef(0)
        const mountedRef = useRef(true)

        useEffect(() => {
          mountedRef.current = true
          return () => {
            mountedRef.current = false
            reqSeqRef.current += 1
          }
        }, [])

        const beginReq = () => {
          reqSeqRef.current += 1
          return reqSeqRef.current
        }

        const isCurrent = (seq) => mountedRef.current && reqSeqRef.current === seq

        const sourceLabel = (source) => {
          if (source === 'credentials') return t('sourceCredentials')
          if (source === 'env') return t('sourceEnv')
          return t('sourceGuest')
        }

        const statusInfo = (code) => {
          const meta = STATUS_META[code]
          return meta
            ? { label: t(meta.key), color: meta.color }
            : { label: code || '—', color: 'var(--dsw-alias-label-secondary)' }
        }

        const loadStatus = useCallback(async (verifyLogin = false) => {
          const seq = beginReq()
          setBusy(true)
          setError('')
          setNotice('')
          const res = await callHost('status', { verifyLogin })
          if (!isCurrent(seq)) return
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || t('statusFailed'))
            return
          }
          setStatus(res.value)
        }, [t])

        const loadTasks = useCallback(async (filter = taskFilter) => {
          const seq = beginReq()
          setBusy(true)
          setError('')
          const res = await callHost('tasks', { status: filter, limit: 50 })
          if (!isCurrent(seq)) return
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || t('tasksFailed'))
            return
          }
          setTasks(Array.isArray(res.value?.rows) ? res.value.rows : [])
        }, [taskFilter, t])

        const loadNotes = useCallback(async () => {
          const seq = beginReq()
          setBusy(true)
          setError('')
          setNotice('')
          const res = await callHost('notes', { limit: 50 })
          if (!isCurrent(seq)) return
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || t('notesFailed'))
            return
          }
          setNotes(Array.isArray(res.value?.notes) ? res.value.notes : [])
        }, [t])

        useEffect(() => {
          if (tab === 'overview') void loadStatus(false)
          else if (tab === 'tasks') void loadTasks(taskFilter)
          else if (tab === 'cache') void loadNotes()
        }, [tab, taskFilter, loadStatus, loadTasks, loadNotes])

        const switchTab = (nextTab) => {
          if (nextTab === tab) return
          setError('')
          setNotice('')
          setTab(nextTab)
        }

        const onTabKeyDown = (ev, index) => {
          let nextIdx = -1
          if (ev.key === 'ArrowRight') nextIdx = (index + 1) % TAB_IDS.length
          else if (ev.key === 'ArrowLeft') nextIdx = (index - 1 + TAB_IDS.length) % TAB_IDS.length
          else if (ev.key === 'Home') nextIdx = 0
          else if (ev.key === 'End') nextIdx = TAB_IDS.length - 1
          if (nextIdx >= 0) {
            ev.preventDefault()
            switchTab(TAB_IDS[nextIdx])
          }
        }

        const onInspectTask = async (taskId) => {
          const seq = beginReq()
          setBusy(true)
          setError('')
          const res = await callHost('task', { taskId })
          if (!isCurrent(seq)) return
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || t('taskDetailFailed'))
            return
          }
          setSelectedTask(res.value)
        }

        const onCancelTask = async (taskId) => {
          const seq = beginReq()
          setBusy(true)
          setError('')
          setNotice('')
          const res = await callHost('cancel', { taskId, reason: 'cancelled_from_dsh_panel' })
          if (!isCurrent(seq)) return
          if (!res.ok) {
            setBusy(false)
            setError(res.error?.message || t('cancelFailed'))
            return
          }
          if (res.value?.ok === false) {
            setBusy(false)
            setError(res.value?.message || t('cancelFailed'))
            return
          }
          setNotice(`${t('cancelledNotice')}: ${taskId}`)
          if (selectedTask?.task?.task_id === taskId) {
            setSelectedTask((prev) => (prev ? { ...prev, task: res.value?.task || prev.task } : null))
          }
          await loadTasks(taskFilter)
        }

        const runDynamics = async (targetQuery = query.trim()) => {
          if (!targetQuery) return
          const seq = beginReq()
          setBusy(true)
          setError('')
          setNotice('')
          const res = await callHost('dynamics', {
            query: targetQuery,
            kind,
            comments: withComments,
            ocr: withOcr,
            count: 5,
            page: 1,
          })
          if (!isCurrent(seq)) return
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || t('dynamicsFailed'))
            return
          }
          const val = res.value || {}
          if (val.ok === false) {
            if (val.error === 'candidates' && Array.isArray(val.candidates)) {
              setQueryView({ type: 'candidates', candidates: val.candidates, raw: val })
              return
            }
            setQueryView(null)
            setError(val.message || t('dynamicsFailed'))
            return
          }
          setQueryView({ type: 'digest', text: val.digest || '', raw: val })
        }

        const runUp = async (targetQuery = query.trim()) => {
          if (!targetQuery) return
          const seq = beginReq()
          setBusy(true)
          setError('')
          setNotice('')
          const res = await callHost('up', { query: targetQuery })
          if (!isCurrent(seq)) return
          setBusy(false)
          if (!res.ok) {
            setError(res.error?.message || t('upFailed'))
            return
          }
          const val = res.value || {}
          if (val.ok === false) {
            if (val.error === 'candidates' && Array.isArray(val.candidates)) {
              setQueryView({ type: 'candidates', candidates: val.candidates, raw: val })
              return
            }
            setQueryView(null)
            setError(val.message || t('upFailed'))
            return
          }
          setQueryView({ type: 'up', profile: val, raw: val })
        }

        const renderOverview = () => {
          if (!status && busy) {
            return h('div', { className: 'be-card be-muted', role: 'status' }, t('loading'))
          }
          const login = status?.login || {}
          const cache = status?.cache || {}
          const counts = status?.tasks || {}
          const capEntries = Object.entries(status?.capabilities || {})
          return h(
            'div',
            { className: 'be-panel' },
            h(
              'div',
              { className: 'be-grid' },
              h(
                'div',
                { className: 'be-card' },
                h('span', { className: 'be-kpi-label' }, t('statusNote')),
                h('span', { className: 'be-kpi-val' }, login.logged_in ? t('loginOk') : t('loginGuest')),
                h(
                  'span',
                  { className: 'be-muted' },
                  login.uname ? `${login.uname} (UID ${login.uid})` : sourceLabel(login.source),
                ),
              ),
              h(
                'div',
                { className: 'be-card' },
                h('span', { className: 'be-kpi-label' }, t('cacheStats')),
                h(
                  'span',
                  { className: 'be-kpi-val' },
                  `${cache.notes ?? 0} / ${cache.transcripts ?? 0} / ${cache.dynamics ?? 0}`,
                ),
                h('span', { className: 'be-muted' }, t('cacheBreakdown')),
              ),
              h(
                'div',
                { className: 'be-card' },
                h('span', { className: 'be-kpi-label' }, t('taskStats')),
                h('span', { className: 'be-kpi-val' }, String(counts.total ?? 0)),
                h(
                  'span',
                  { className: 'be-muted' },
                  `${t('taskBreakdownPrefix')} ${(counts.queued || 0) + (counts.running || 0)} · ${t('taskBreakdownDone')} ${counts.succeeded || 0}`,
                ),
              ),
            ),
            h(
              'div',
              { className: 'be-card' },
              h('span', { className: 'be-kpi-label' }, t('capabilities')),
              capEntries.length
                ? h(
                    'div',
                    { className: 'be-row' },
                    ...capEntries.map(([name, ok]) =>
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
                  )
                : h('span', { className: 'be-muted' }, t('emptyCaps')),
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
            { className: 'be-panel' },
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
                    'aria-pressed': val === taskFilter,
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
                ? h('div', { className: 'be-muted', role: 'status' }, busy ? t('loading') : t('emptyTasks'))
                : h(
                    'table',
                    { className: 'be-table' },
                    h(
                      'thead',
                      null,
                      h(
                        'tr',
                        null,
                        h('th', null, t('colStatus')),
                        h('th', null, t('colTask')),
                        h('th', null, t('colStage')),
                        h('th', null, t('colTime')),
                        h('th', null, t('colActions')),
                      ),
                    ),
                    h(
                      'tbody',
                      null,
                      ...tasks.map((row) => {
                        const badge = statusInfo(row.status)
                        const active = row.status === 'queued' || row.status === 'running'
                        const idRef = row.bvid ? `${row.bvid} P${row.page || 1}` : (row.label || row.task_id)
                        return h(
                          'tr',
                          { key: row.task_id },
                          h('td', { style: { color: badge.color, fontWeight: 600 } }, badge.label),
                          h(
                            'td',
                            null,
                            row.title ? h('div', null, row.title) : null,
                            h('div', { className: 'be-mono be-muted' }, idRef),
                          ),
                          h('td', null, row.progress || row.stage || '—'),
                          h('td', null, formatTime(row.created, t('dateLocale'))),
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
              ? (() => {
                  const task = selectedTask.task || {}
                  const badge = statusInfo(task.status)
                  return h(
                    'div',
                    { className: 'be-card' },
                    h(
                      'div',
                      { className: 'be-head' },
                      h('strong', null, task.title || task.bvid || task.task_id || ''),
                      h('button', { type: 'button', className: 'be-btn', onClick: () => setSelectedTask(null) }, t('close')),
                    ),
                    h(
                      'div',
                      { className: 'be-row' },
                      h('span', { className: 'be-chip', style: { color: badge.color } }, `${t('statusNote')}: ${badge.label}`),
                      task.bvid ? h('span', { className: 'be-chip be-mono' }, `${task.bvid} P${task.page || 1}`) : null,
                      task.stage ? h('span', { className: 'be-chip' }, `${t('stageLabel')}: ${task.stage}`) : null,
                      task.error ? h('span', { className: 'be-chip', style: { color: 'var(--dsw-alias-state-error-primary)' } }, `${t('errorLabel')}: ${task.error}`) : null,
                    ),
                    task.reason ? h('div', { className: 'be-muted' }, `${t('reasonLabel')}: ${task.reason}`) : null,
                    h('pre', { className: 'be-pre' }, selectedTask.note || t('noNote')),
                  )
                })()
              : null,
          )

        const renderQueryView = () => {
          if (!queryView) return null
          if (queryView.type === 'candidates') {
            return h(
              'div',
              { className: 'be-card' },
              h('strong', null, t('candidatesTitle')),
              h(
                'div',
                { className: 'be-row' },
                ...queryView.candidates.map((cand) =>
                  h(
                    'button',
                    {
                      key: String(cand.uid),
                      type: 'button',
                      className: 'be-btn',
                      onClick: () => {
                        const uid = String(cand.uid)
                        setQuery(uid)
                        void runDynamics(uid)
                      },
                    },
                    `${cand.name || uid} (UID ${uid})`,
                  ),
                ),
              ),
            )
          }
          if (queryView.type === 'up') {
            const p = queryView.profile || {}
            const archives = Array.isArray(p.archives) ? p.archives : []
            return h(
              'div',
              { className: 'be-card' },
              h('strong', null, `${p.name || ''} (UID ${p.uid || ''})`),
              h(
                'div',
                { className: 'be-row' },
                h('span', { className: 'be-chip' }, `${t('upFans')}: ${p.fans ?? 0}`),
                h('span', { className: 'be-chip' }, `${t('upLevel')}: Lv${p.level ?? 0}`),
                h('span', { className: 'be-chip' }, `${t('upArchives')}: ${p.archive_count ?? archives.length}`),
              ),
              h('div', { className: 'be-muted' }, p.sign || t('upNoSign')),
              archives.length
                ? h(
                    'div',
                    null,
                    h('div', { className: 'be-kpi-label' }, t('upRecent')),
                    h('ul', { className: 'be-list' }, ...archives.map((title, idx) => h('li', { key: idx }, title))),
                  )
                : null,
              h(
                'details',
                { className: 'be-details' },
                h('summary', null, t('rawJsonLabel')),
                h('pre', { className: 'be-pre be-mono' }, JSON.stringify(queryView.raw, null, 2)),
              ),
            )
          }
          return h(
            'div',
            { className: 'be-card' },
            h('strong', null, t('resultTitle')),
            h('pre', { className: 'be-pre' }, queryView.text || ''),
          )
        }

        const renderDynamics = () => {
          const canQuery = Boolean(query.trim()) && !busy
          return h(
            'div',
            { className: 'be-panel' },
            h(
              'form',
              {
                className: 'be-card',
                onSubmit: (ev) => {
                  ev.preventDefault()
                  void runDynamics()
                },
              },
              h(
                'div',
                { className: 'be-row' },
                h('input', {
                  type: 'text',
                  className: 'be-input',
                  'aria-label': t('queryAria'),
                  value: query,
                  placeholder: t('queryPlaceholder'),
                  onChange: (ev) => setQuery(ev.target.value),
                }),
                h(
                  'select',
                  {
                    className: 'be-select',
                    'aria-label': t('kindAria'),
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
                h('button', { type: 'submit', className: 'be-btn be-btn-primary', disabled: !canQuery }, t('fetchDynamics')),
                h('button', { type: 'button', className: 'be-btn', disabled: !canQuery, onClick: () => runUp() }, t('fetchUp')),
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
            renderQueryView(),
          )
        }

        const renderCache = () =>
          h(
            'div',
            { className: 'be-card be-table-wrap' },
            !notes.length
              ? h('div', { className: 'be-muted', role: 'status' }, busy ? t('loading') : t('emptyNotes'))
              : h(
                  'table',
                  { className: 'be-table' },
                  h('thead', null, h('tr', null, h('th', null, 'BV'), h('th', null, t('colTitle')), h('th', null, 'UP'), h('th', null, t('colUpdated')))),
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
                        h('td', null, formatTime(n.created, t('dateLocale'))),
                      ),
                    ),
                  ),
                ),
          )

        const tabMeta = [
          ['overview', t('tabOverview')],
          ['tasks', t('tabTasks')],
          ['dynamics', t('tabDynamics')],
          ['cache', t('tabCache')],
        ]

        return h(
          'div',
          { className: 'be-page' },
          h('style', null, STYLES),
          h(
            'div',
            { className: 'be-inner' },
            h(
              'div',
              { className: 'be-head', 'data-window-drag': true },
              h('div', null, h('h1', { className: 'be-title' }, t('title')), h('p', { className: 'be-sub' }, t('subtitle'))),
              h(
                'div',
                { className: 'be-actions' },
                tab === 'overview'
                  ? h('button', { type: 'button', className: 'be-btn', disabled: busy, onClick: () => loadStatus(true) }, t('verifyLogin'))
                  : null,
                tab !== 'dynamics'
                  ? h(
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
                    )
                  : null,
              ),
            ),
            error ? h('div', { className: 'be-err', role: 'alert' }, error) : null,
            notice ? h('div', { className: 'be-notice', role: 'status' }, notice) : null,
            h(
              'div',
              { className: 'be-tabs', role: 'tablist' },
              ...tabMeta.map(([id, label], index) =>
                h(
                  'button',
                  {
                    key: id,
                    id: `be-tab-${id}`,
                    type: 'button',
                    role: 'tab',
                    className: 'be-tab',
                    'aria-selected': tab === id,
                    'aria-controls': `be-panel-${id}`,
                    tabIndex: tab === id ? 0 : -1,
                    'data-active': tab === id ? 'true' : 'false',
                    onClick: () => switchTab(id),
                    onKeyDown: (ev) => onTabKeyDown(ev, index),
                  },
                  label,
                ),
              ),
            ),
            h(
              'div',
              {
                id: `be-panel-${tab}`,
                role: 'tabpanel',
                'aria-labelledby': `be-tab-${tab}`,
              },
              tab === 'overview' ? renderOverview() : null,
              tab === 'tasks' ? renderTasks() : null,
              tab === 'dynamics' ? renderDynamics() : null,
              tab === 'cache' ? renderCache() : null,
            ),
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
