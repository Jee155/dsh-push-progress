window.__ModuleLoader__.load({
  id: 'dsh-plugin-git-push-visualizer',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'git-push-visualizer';
    const HEADER = 'x-dsh-git-push';
    const STREAM_PATH = '/git-push/stream';
    const CANCEL_PATH = '/git-push/cancel';
    const RETRY_PATH = '/git-push/retry';

    const EN = {
      title: 'Push progress',
      open: 'Open push progress',
      idle: 'No push in progress. An agent calls the git_push tool to open this panel automatically.',
      connecting: 'Connecting to the push service…',
      reconnecting: 'Connection lost, reconnecting…',
      working: 'Working…',
      cancel: 'Cancel',
      canceling: 'Canceling…',
      retry: 'Retry',
      retrying: 'Retrying…',
      close: 'Close',
      log: 'Live output',
      waiting: 'Waiting for git output…',
      success: 'Push succeeded',
      failed: 'Push failed',
      canceled: 'Push canceled',
      upToDate: 'Everything up-to-date',
      actionFailed: 'The request failed. Try again.',
      objects: '{done}/{total} objects',
      written: '{bytes} written',
      eta: '~{s}s left',
      'stage.counting': 'Counting',
      'stage.compressing': 'Compressing',
      'stage.writing': 'Transfer',
      'stage.remote': 'Remote',
      'reason.user': 'Canceled by the user in the push panel.',
      'reason.timeout': 'The push timed out.',
      'reason.aborted': 'Canceled together with the tool call.',
      'reason.disposed': 'Stopped because the plugin was disabled.',
    };

    const ZH = {
      title: '推送进度',
      open: '打开推送进度',
      idle: '当前没有推送。agent 调用 git_push 工具时会自动打开此面板。',
      connecting: '正在连接推送服务…',
      reconnecting: '连接已断开，正在重连…',
      working: '进行中…',
      cancel: '取消',
      canceling: '正在取消…',
      retry: '重试',
      retrying: '正在重试…',
      close: '关闭',
      log: '实时输出',
      waiting: '等待 git 输出…',
      success: '推送成功',
      failed: '推送失败',
      canceled: '推送已取消',
      upToDate: '已是最新，无需推送',
      actionFailed: '请求失败，请重试。',
      objects: '{done}/{total} 个对象',
      written: '已写入 {bytes}',
      eta: '约剩 {s} 秒',
      'stage.counting': '统计',
      'stage.compressing': '压缩',
      'stage.writing': '传输',
      'stage.remote': '远端',
      'reason.user': '已在推送面板中被取消。',
      'reason.timeout': '推送超时。',
      'reason.aborted': '随工具调用一起中止。',
      'reason.disposed': '插件被停用，推送已终止。',
    };

    const CSS = [
      '.gpv-backdrop{position:fixed;inset:0;z-index:1200;display:flex;align-items:center;justify-content:center;padding:24px;',
      'background:color-mix(in srgb,var(--dsw-alias-bg-base) 34%,transparent);',
      '-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);animation:gpv-fade 140ms ease-out;}',
      '.gpv-panel{width:min(880px,94vw);max-height:88vh;display:flex;flex-direction:column;gap:14px;padding:18px 20px 16px;',
      'border-radius:20px;border:1px solid var(--dsw-alias-border-l1);',
      'background:color-mix(in srgb,var(--dsw-alias-bg-overlay) 62%,transparent);',
      '-webkit-backdrop-filter:blur(28px) saturate(150%);backdrop-filter:blur(28px) saturate(150%);',
      'box-shadow:0 24px 80px color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent),',
      'inset 0 1px 0 color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);',
      'color:var(--dsw-alias-label-primary);animation:gpv-in 160ms ease-out;overflow:auto;}',
      '.gpv-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;}',
      '.gpv-title-row{display:flex;align-items:center;gap:8px;}',
      '.gpv-title{margin:0;font-size:15px;font-weight:600;letter-spacing:.01em;}',
      '.gpv-brand-dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-brand-primary);',
      'box-shadow:0 0 0 4px color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent);}',
      '.gpv-subtitle{margin-top:4px;font-size:12px;color:var(--dsw-alias-label-secondary);',
      'font-family:ui-monospace,SFMono-Regular,Consolas,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:72ch;}',
      '.gpv-conn{font-size:12px;color:var(--dsw-alias-state-warn-primary);}',
      '.gpv-icon-btn{width:30px;height:30px;border-radius:9px;border:1px solid transparent;background:transparent;',
      'color:var(--dsw-alias-label-secondary);font-size:15px;line-height:1;cursor:pointer;}',
      '.gpv-icon-btn:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);',
      'color:var(--dsw-alias-label-primary);}',
      '.gpv-stages{display:flex;flex-wrap:wrap;gap:8px;}',
      '.gpv-stage{display:inline-flex;align-items:center;gap:7px;padding:5px 10px;border-radius:999px;',
      'border:1px solid var(--dsw-alias-border-l1);',
      'background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 50%,transparent);font-size:12px;',
      'color:var(--dsw-alias-label-secondary);}',
      '.gpv-stage-dot{width:7px;height:7px;border-radius:50%;',
      'background:color-mix(in srgb,var(--dsw-alias-label-secondary) 35%,transparent);}',
      '.gpv-stage-done{color:var(--dsw-alias-label-primary);}',
      '.gpv-stage-done .gpv-stage-dot{background:var(--dsw-alias-brand-primary);}',
      '.gpv-stage-active{color:var(--dsw-alias-label-primary);',
      'border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent);',
      'background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);}',
      '.gpv-stage-active .gpv-stage-dot{background:var(--dsw-alias-brand-primary);',
      'animation:gpv-pulse 1.3s ease-in-out infinite;}',
      '.gpv-stage-failed{color:var(--dsw-alias-state-error-primary);',
      'border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent);}',
      '.gpv-stage-failed .gpv-stage-dot{background:var(--dsw-alias-state-error-primary);}',
      '.gpv-progress{display:flex;align-items:center;gap:12px;}',
      '.gpv-bar{flex:1;height:10px;border-radius:999px;overflow:hidden;',
      'background:color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent);}',
      '.gpv-bar-fill{height:100%;border-radius:inherit;',
      'background:linear-gradient(90deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 72%,transparent),var(--dsw-alias-brand-primary));',
      'transition:width 180ms ease;}',
      '.gpv-bar-fill.gpv-indeterminate{width:32%;animation:gpv-slide 1.2s ease-in-out infinite;}',
      '.gpv-percent{min-width:46px;text-align:right;font-size:13px;font-variant-numeric:tabular-nums;}',
      '.gpv-stats{display:flex;flex-wrap:wrap;gap:6px;}',
      '.gpv-chip{font-size:12px;color:var(--dsw-alias-label-secondary);padding:3px 9px;border-radius:999px;',
      'border:1px solid var(--dsw-alias-border-l1);',
      'background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 45%,transparent);font-variant-numeric:tabular-nums;}',
      '.gpv-log-head{font-size:12px;color:var(--dsw-alias-label-secondary);margin-bottom:6px;}',
      '.gpv-log{margin:0;padding:10px 12px;max-height:170px;overflow:auto;border-radius:12px;',
      'border:1px solid var(--dsw-alias-border-l1);',
      'background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%,transparent);',
      'font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;line-height:1.55;',
      'color:var(--dsw-alias-label-secondary);white-space:pre-wrap;word-break:break-all;}',
      '.gpv-banner{border-radius:12px;padding:9px 12px;font-size:13px;border:1px solid;}',
      '.gpv-banner-success{color:var(--dsw-alias-state-success-primary);',
      'border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 40%,transparent);',
      'background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,transparent);}',
      '.gpv-banner-failed{color:var(--dsw-alias-state-error-primary);',
      'border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,transparent);',
      'background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);}',
      '.gpv-banner-canceled{color:var(--dsw-alias-label-secondary);border-color:var(--dsw-alias-border-l1);',
      'background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 40%,transparent);}',
      '.gpv-banner-detail{margin-top:4px;font-size:12px;opacity:.9;white-space:pre-wrap;word-break:break-word;',
      'max-height:84px;overflow:auto;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;}',
      '.gpv-idle{padding:26px 8px 30px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.7;}',
      '.gpv-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;}',
      '.gpv-actions{display:flex;gap:8px;}',
      '.gpv-btn{height:30px;padding:0 14px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);',
      'background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 60%,transparent);',
      'color:var(--dsw-alias-label-primary);font-size:13px;cursor:pointer;}',
      '.gpv-btn:hover{border-color:var(--dsw-alias-border-l2);}',
      '.gpv-btn:disabled{opacity:.55;cursor:default;}',
      '.gpv-btn-primary{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,transparent);',
      'background:color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);',
      'color:var(--dsw-alias-brand-primary);}',
      '.gpv-notice{font-size:12px;color:var(--dsw-alias-state-error-primary);}',
      '@keyframes gpv-fade{from{opacity:0}to{opacity:1}}',
      '@keyframes gpv-in{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}',
      '@keyframes gpv-pulse{0%,100%{opacity:1}50%{opacity:.55}}',
      '@keyframes gpv-slide{0%{transform:translateX(-110%)}100%{transform:translateX(330%)}}',
      '@media (prefers-reduced-motion:reduce){.gpv-backdrop,.gpv-panel,.gpv-stage-active .gpv-stage-dot,',
      '.gpv-bar-fill,.gpv-bar-fill.gpv-indeterminate{animation:none!important;transition:none!important}}',
    ].join('');

    function format(template, vars) {
      if (!vars) return template;
      return Object.keys(vars).reduce(
        (text, key) => text.split(`{${key}}`).join(String(vars[key])),
        template,
      );
    }

    function createStore() {
      let state = { run: null, open: false, closedRunId: null, connected: null, notice: null };
      const listeners = new Set();
      return {
        get: () => state,
        set(patch) {
          state = { ...state, ...patch };
          for (const listener of [...listeners]) listener(state);
        },
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };
    }

    function useStore(store) {
      const [snapshot, setSnapshot] = React.useState(store.get());
      React.useEffect(() => store.subscribe(setSnapshot), [store]);
      return snapshot;
    }

    function useLocaleRevision(ctx) {
      const [, setRevision] = React.useState(0);
      React.useEffect(() => ctx.locale.subscribe(() => setRevision((value) => value + 1)), [ctx]);
    }

    function Icon({ size }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          'aria-hidden': true,
          style: { display: 'block', flex: 'none' },
        },
        h('path', { d: 'M7 5.5v9', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
        h('path', {
          d: 'M7 10.5c0 3.2 2.6 5.5 5.8 5.5H16',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
        }),
        h('circle', { cx: 7, cy: 4.4, r: 1.7, fill: 'currentColor' }),
        h('circle', { cx: 7, cy: 15.6, r: 1.7, fill: 'currentColor' }),
        h('circle', { cx: 16.6, cy: 16, r: 1.7, fill: 'currentColor' }),
        h('rect', { x: 11, y: 20, width: 10.5, height: 2.4, rx: 1.2, fill: 'currentColor', opacity: 0.4 }),
        h('rect', { x: 11, y: 20, width: 6.5, height: 2.4, rx: 1.2, fill: 'currentColor' }),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        for (const id of ['en', 'zh', 'zh-CN']) {
          const dict = id === 'en' ? EN : ZH;
          ctx.effect(() => ctx.locale.register(NS, id, dict));
        }
        const translate = ctx.locale.bind(NS);
        const t = (key, vars) => format(translate(key), vars);
        const store = createStore();

        function applyRun(run) {
          if (!run || typeof run !== 'object') return;
          const current = store.get();
          const shouldOpen =
            run.status === 'running' && run.autoOpen !== false && run.runId !== current.closedRunId;
          store.set(shouldOpen ? { run, open: true } : { run });
        }

        async function post(path, body) {
          const response = await fetch(path, {
            method: 'POST',
            headers: { 'content-type': 'application/json', [HEADER]: '1' },
            body: JSON.stringify(body || {}),
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json().catch(() => ({}));
        }

        const actions = {
          open() {
            store.set({ open: true, notice: null });
          },
          close() {
            const run = store.get().run;
            store.set({ open: false, closedRunId: run && run.runId ? run.runId : null, notice: null });
          },
          toggle() {
            if (store.get().open) actions.close();
            else actions.open();
          },
          async cancel() {
            const run = store.get().run;
            if (!run || !run.runId) return;
            await post(CANCEL_PATH, { runId: run.runId });
          },
          async retry() {
            const run = store.get().run;
            if (!run || !run.runId) return;
            await post(RETRY_PATH, { runId: run.runId });
          },
        };

        function startStream(signal) {
          const decoder = new TextDecoder();
          (async () => {
            let delay = 500;
            while (!signal.aborted) {
              try {
                const response = await fetch(STREAM_PATH, {
                  headers: { [HEADER]: '1' },
                  cache: 'no-store',
                  signal,
                });
                if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
                delay = 500;
                store.set({ connected: true });
                const reader = response.body.getReader();
                let buffer = '';
                while (!signal.aborted) {
                  const { value, done } = await reader.read();
                  if (done) break;
                  buffer += decoder.decode(value, { stream: true });
                  let boundary;
                  while ((boundary = buffer.indexOf('\n\n')) >= 0) {
                    const frame = buffer.slice(0, boundary);
                    buffer = buffer.slice(boundary + 2);
                    for (const line of frame.split('\n')) {
                      if (!line.startsWith('data:')) continue;
                      try {
                        applyRun(JSON.parse(line.slice(5).trim()));
                      } catch {
                        /* malformed frame */
                      }
                    }
                  }
                }
              } catch {
                /* fall through to reconnect */
              }
              if (signal.aborted) break;
              store.set({ connected: false });
              await new Promise((resolve) => {
                const timer = setTimeout(resolve, delay);
                signal.addEventListener(
                  'abort',
                  () => {
                    clearTimeout(timer);
                    resolve();
                  },
                  { once: true },
                );
              });
              delay = Math.min(Math.round(delay * 1.7), 8000);
            }
          })();
        }

        function HeaderButton() {
          useLocaleRevision(ctx);
          const state = useStore(store);
          const [hover, setHover] = React.useState(false);
          const run = state.run;
          const running = Boolean(run && run.status === 'running');
          const percent = running && typeof run.percent === 'number' ? `${Math.round(run.percent)}%` : running ? '…' : '';
          const mark =
            !running && run && run.status !== 'idle'
              ? run.status === 'success'
                ? '✓'
                : run.status === 'failed'
                  ? '!'
                  : run.status === 'canceled'
                    ? '–'
                    : ''
              : '';
          const active = state.open;
          return h(
            'button',
            {
              type: 'button',
              title: t('open'),
              'aria-label': t('open'),
              onClick: actions.toggle,
              onMouseEnter: () => setHover(true),
              onMouseLeave: () => setHover(false),
              style: {
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                height: 26,
                padding: '0 9px',
                borderRadius: 999,
                border: '1px solid ' + (active || running
                  ? 'color-mix(in srgb, var(--dsw-alias-brand-primary) 50%, transparent)'
                  : 'var(--dsw-alias-border-l1)'),
                background:
                  active || hover
                    ? 'color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent)'
                    : 'color-mix(in srgb, var(--dsw-alias-bg-layer-1) 55%, transparent)',
                color: 'var(--dsw-alias-label-primary)',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 550,
                lineHeight: 1,
                fontVariantNumeric: 'tabular-nums',
                WebkitBackdropFilter: 'blur(14px) saturate(140%)',
                backdropFilter: 'blur(14px) saturate(140%)',
              },
            },
            h(Icon, { size: 15 }),
            percent ? h('span', null, percent) : null,
            mark
              ? h(
                  'span',
                  {
                    style: {
                      color:
                        run.status === 'failed'
                          ? 'var(--dsw-alias-state-error-primary)'
                          : run.status === 'success'
                            ? 'var(--dsw-alias-state-success-primary)'
                            : 'var(--dsw-alias-label-secondary)',
                    },
                  },
                  mark,
                )
              : null,
          );
        }

        function Overlay() {
          useLocaleRevision(ctx);
          const state = useStore(store);
          const [pending, setPending] = React.useState(null);
          const closeRef = React.useRef(null);
          const logRef = React.useRef(null);
          const open = state.open;

          React.useEffect(() => {
            if (!open) return undefined;
            const onKey = (event) => {
              if (event.key === 'Escape') actions.close();
            };
            document.addEventListener('keydown', onKey);
            const timer = setTimeout(() => {
              if (closeRef.current) closeRef.current.focus();
            }, 40);
            return () => {
              document.removeEventListener('keydown', onKey);
              clearTimeout(timer);
            };
          }, [open]);

          React.useEffect(() => {
            const element = logRef.current;
            if (element) element.scrollTop = element.scrollHeight;
          }, [state.run && state.run.log ? state.run.log.length : 0, open]);

          if (!open) return null;

          const run = state.run;
          const hasRun = Boolean(run && run.status !== 'idle');
          const status = hasRun ? run.status : 'idle';
          const running = status === 'running';
          const percent =
            hasRun && typeof run.percent === 'number' ? Math.max(0, Math.min(100, run.percent)) : null;
          const stages = hasRun && Array.isArray(run.stages) ? run.stages : [];
          const subtitle = hasRun
            ? [run.repoName, run.branch ? (run.upstream ? `${run.branch} → ${run.upstream}` : run.branch) : null]
                .filter(Boolean)
                .join(' · ')
            : '';
          const stats = [];
          if (hasRun && run.objects && run.objects.total > 0) {
            stats.push(t('objects', { done: run.objects.done, total: run.objects.total }));
          }
          if (hasRun && run.bytes) stats.push(t('written', { bytes: run.bytes }));
          if (hasRun && run.speed) stats.push(run.speed);
          if (running && run.etaSeconds) stats.push(t('eta', { s: run.etaSeconds }));

          const summary = hasRun && Array.isArray(run.summary) ? run.summary : [];
          const banner =
            status === 'success'
              ? h(
                  'div',
                  { className: 'gpv-banner gpv-banner-success', role: 'status' },
                  h('div', null, run.upToDate ? t('upToDate') : t('success')),
                  summary.length
                    ? h(
                        'div',
                        { className: 'gpv-banner-detail' },
                        summary.map((line, index) => h('div', { key: index }, line)),
                      )
                    : null,
                )
              : status === 'failed'
                ? h(
                    'div',
                    { className: 'gpv-banner gpv-banner-failed', role: 'alert' },
                    h('div', null, t('failed')),
                    run.cancelReason === 'timeout'
                      ? h('div', { className: 'gpv-banner-detail' }, t('reason.timeout'))
                      : run.error
                        ? h('div', { className: 'gpv-banner-detail' }, run.error)
                        : null,
                  )
                : status === 'canceled'
                  ? h(
                      'div',
                      { className: 'gpv-banner gpv-banner-canceled', role: 'status' },
                      h('div', null, t('canceled')),
                      run.cancelReason && t(`reason.${run.cancelReason}`) !== `reason.${run.cancelReason}`
                        ? h('div', { className: 'gpv-banner-detail' }, t(`reason.${run.cancelReason}`))
                        : null,
                    )
                  : null;

          async function onCancel() {
            setPending('cancel');
            try {
              await actions.cancel();
            } catch {
              store.set({ notice: 'actionFailed' });
            } finally {
              setPending(null);
            }
          }

          async function onRetry() {
            setPending('retry');
            try {
              await actions.retry();
            } catch {
              store.set({ notice: 'actionFailed' });
            } finally {
              setPending(null);
            }
          }

          return h(
            'div',
            {
              className: 'gpv-backdrop',
              key: 'git-push-backdrop',
              onMouseDown: (event) => {
                if (event.target === event.currentTarget) actions.close();
              },
            },
            h('style', { key: 'git-push-css' }, CSS),
            h(
              'section',
              {
                className: 'gpv-panel',
                role: 'dialog',
                'aria-modal': 'true',
                'aria-label': t('title'),
              },
              h(
                'header',
                { className: 'gpv-head' },
                h(
                  'div',
                  { style: { minWidth: 0 } },
                  h(
                    'div',
                    { className: 'gpv-title-row' },
                    h('span', { className: 'gpv-brand-dot', 'aria-hidden': true }),
                    h('h2', { className: 'gpv-title' }, t('title')),
                  ),
                  subtitle ? h('div', { className: 'gpv-subtitle', title: run.repo }, subtitle) : null,
                  state.connected === false
                    ? h('div', { className: 'gpv-conn' }, t('reconnecting'))
                    : state.connected === null
                      ? h('div', { className: 'gpv-conn' }, t('connecting'))
                      : null,
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'gpv-icon-btn',
                    ref: closeRef,
                    onClick: actions.close,
                    title: t('close'),
                    'aria-label': t('close'),
                  },
                  '✕',
                ),
              ),

              hasRun
                ? h(
                    'div',
                    { className: 'gpv-stages' },
                    stages.map((stage) =>
                      h(
                        'div',
                        {
                          key: stage.key,
                          className: `gpv-stage gpv-stage-${stage.state}`,
                        },
                        h('span', { className: 'gpv-stage-dot', 'aria-hidden': true }),
                        h('span', null, t(`stage.${stage.key}`)),
                      ),
                    ),
                  )
                : null,

              hasRun
                ? h(
                    'div',
                    { className: 'gpv-progress' },
                    h(
                      'div',
                      {
                        className: 'gpv-bar',
                        role: 'progressbar',
                        'aria-valuemin': 0,
                        'aria-valuemax': 100,
                        'aria-valuenow': percent === null ? undefined : Math.round(percent),
                        'aria-label': t('title'),
                      },
                      h('div', {
                        className:
                          'gpv-bar-fill' + (percent === null && running ? ' gpv-indeterminate' : ''),
                        style: percent === null ? undefined : { width: `${percent}%` },
                      }),
                    ),
                    h(
                      'span',
                      { className: 'gpv-percent' },
                      percent === null ? (running ? t('working') : '') : `${Math.round(percent)}%`,
                    ),
                  )
                : null,

              stats.length
                ? h(
                    'div',
                    { className: 'gpv-stats' },
                    stats.map((text, index) => h('span', { key: index, className: 'gpv-chip' }, text)),
                  )
                : null,

              hasRun
                ? h(
                    'div',
                    null,
                    h('div', { className: 'gpv-log-head' }, t('log')),
                    h('pre', { className: 'gpv-log', ref: logRef }, run.log && run.log.length ? run.log.join('\n') : t('waiting')),
                  )
                : h('div', { className: 'gpv-idle' }, t('idle')),

              banner,
              h(
                'footer',
                { className: 'gpv-foot' },
                state.notice
                  ? h('span', { className: 'gpv-notice', role: 'alert' }, t(state.notice))
                  : h('span'),
                h(
                  'div',
                  { className: 'gpv-actions' },
                  running
                    ? h(
                        'button',
                        {
                          type: 'button',
                          className: 'gpv-btn',
                          onClick: onCancel,
                          disabled: pending !== null,
                        },
                        pending === 'cancel' ? t('canceling') : t('cancel'),
                      )
                    : null,
                  status === 'failed' || status === 'canceled'
                    ? h(
                        'button',
                        {
                          type: 'button',
                          className: 'gpv-btn gpv-btn-primary',
                          onClick: onRetry,
                          disabled: pending !== null,
                        },
                        pending === 'retry' ? t('retrying') : t('retry'),
                      )
                    : null,
                  h(
                    'button',
                    { type: 'button', className: 'gpv-btn', onClick: actions.close },
                    t('close'),
                  ),
                ),
              ),
            ),
          );
        }

        ctx.effect(() => {
          const controller = new AbortController();
          startStream(controller.signal);
          return () => controller.abort();
        });

        ctx.effect(() =>
          ctx.slots.inject('shell.overlay', () =>
            ctx.slots.register(
              { name: 'shell.overlay', id: 'git-push-visualizer', order: 30 },
              Overlay,
            ),
          ),
        );

        ctx.effect(() =>
          ctx.slots.inject('conversation.session.header.utilities', () =>
            ctx.slots.register(
              { name: 'conversation.session.header.utilities', id: 'git-push', order: 30 },
              HeaderButton,
            ),
          ),
        );
      },
    };
  },
});
