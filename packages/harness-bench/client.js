/**
 * Web half of the Harness Bench bundle: a compact score pill in the composer
 * dock that expands into the latest scorecard.
 *
 * The panel is read-only: scans are started by the agent tools, so the page
 * never needs a write endpoint. Data comes from the Host's JSON resource route.
 */
window.__ModuleLoader__.load({
  id: '@local/harness-bench',
  factory(require) {
    const React = require('react');
    // Shared by the web platform; the popup portals to <body> so no ancestor
    // transform or overflow can clip or re-anchor it.
    let createPortal = null;
    try {
      createPortal = require('react-dom').createPortal || null;
    } catch {
      createPortal = null;
    }
    const h = React.createElement;
    const { useCallback, useEffect, useState } = React;

    const STRINGS = {
      en: {
        language: 'Language',
        open: 'Harness Bench',
        title: 'Harness Bench scorecard',
        refresh: 'Refresh',
        close: 'Close',
        loading: 'Loading…',
        empty: 'No saved run yet. Ask the agent to run harness_bench_scan on a session log.',
        error: 'The scorecard route is unavailable in this window.',
        hint: 'Run harness_bench_scan, then reopen this panel.',
        composite: 'Composite',
        tokens: 'Tokens',
        input: 'Input',
        cache: 'Cache',
        output: 'Output',
        total: 'Total',
        cost: 'Cost (est.)',
        calls: 'Calls',
        tools: 'Tool calls',
        skills: 'Skills',
        plugins: 'Plugins',
        errors: 'Errors',
        topTools: 'Top tools',
        flags: 'Flags',
        report: 'Report',
        run: 'Run',
        tokensDimension: 'Token',
        logging: 'Logging',
        callsDimension: 'Calls',
        visualization: 'Visualization',
        reproducibility: 'Reproducibility',
        task: 'Task',
        evidence: 'Evidence',
        effectiveness: 'Effectiveness',
        rules: 'Rules',
        agents: 'Agents',
        hooks: 'Hooks',
        workflows: 'Workflows',
        contextDocs: 'Context docs',
        consistency: 'Consistency',
        errorPrevention: 'Error prevention',
        repeatability: 'Repeatability',
        automation: 'Automation',
        evolution: 'Evolution',
        liveTitle: 'Live · this session',
        liveSource: 'Scorecard of this session at its last turn end',
        savedSource: 'Latest saved run',
        partial: 'partial capture',
        liveWaiting: 'Live figures update as the session runs; the full scorecard appears after the first turn ends.',
        cacheHit: 'Cache hit',
        context: 'Context',
        turnsSteps: 'Turns / steps',
        pending: 'Running tools',
        alerts: 'Alerts',
        noAlerts: 'No threshold alerts.',
        core: 'Core',
        skill: 'Skill',
        mcp: 'MCP',
        plugin: 'Plugin',
        subagent: 'Subagent',
        toolErrors: 'Tool errors',
        turnErrors: 'Failed turns',
        turnErrorsHint: 'Turns that ended with an error (API, quota, model switch); not tool failures',
        taskScore: 'Task score Q',
        taskSuccess: 'success',
        taskFailed: 'not a success',
        taskFull: 'every case passed',
        gateFailed: 'safety gate failed',
        notGraded: 'Not graded',
        notGradedHint: 'A chat session has no task to check, so it gets figures, not a score. Run a task with harness_bench_run to get Q.',
        figures: 'Session figures',
        turnsOk: 'Turns ok',
        turnsFailed: 'Turns failed',
        toolErrorRate: 'Tool errors',
        errorStreak: 'Error streak',
        freshTokens: 'Fresh tokens',
        cacheHit: 'Cache hit',
        peakContext: 'Peak context',
        capability: 'Harness capability',
        capabilityHint: 'What this harness log records (tokens, calls, logging…). Same for every session of one harness: it compares harnesses, not sessions.',
        capabilityNote: 'A property of the harness, not of this session.',
        declared: 'declared, not scored',
        gaps: 'Not recorded',
        sourceSession: "This session",
        sourceSaved: "Latest saved run",
        savedProject: "Project audit: how well the repo is harnessed (rules, skills, hooks…), not this session",
        savedSession: "Saved session run",
        openCharts: "Charts",
        chartsTitle: "Harness Bench charts",
        chartsGuide: "Tokens, context, tool calls and alerts per step",
        chartTokens: "Tokens per step",
        chartContext: "Context used per step",
        chartCategories: "Tool calls by type",
        chartAlerts: "Alerts along the run",
        chartsEmpty: "Charts appear after the first model step with token usage.",
        hoverHint: "Hover a step to read its numbers.",
        step: "Step",
        turn: "turn",
        cacheWrite: "Cache write",
        window: "window",
        noWindow: "window unknown (relative to peak)",
        contextUsed: "Context used",
        thresholds: "Alert thresholds 80% / 95%",
        compaction: "Compaction",
        failed: "failed",
        warning: "warning",
        errorLabel: "error",
        droppedPoints: "Older steps not charted",
        other: "Other",
        bench: "Bench",
        benchmarkCriteria: 'Benchmark task outcomes (agent + harness)',
        benchmarkCoverage: 'Coverage',
        benchmarkIncomplete: 'Partial coverage — not a full benchmark result.',
        benchmarkCriterion: 'Criterion',
        benchmarkValue: 'Result',
        benchmarkUnit: 'Unit',
        benchmarkBasis: 'Measure / source',
        benchmarkUnscored: 'Not scored',
        benchmarkFailed: 'Failed',
        benchmarkNotRun: 'Not run',
        benchmarkNotReported: 'Not reported',
        runTitle: 'Official benchmark runs',
        runHint: 'Preflight the machine, prepare missing pinned inputs, run each official evaluator, and put its native metrics into the table below. No cross-benchmark total.',
        runAll: 'Run evaluation',
        runSmoke: 'Smoke run',
        runCancel: 'Cancel',
        runAgain: 'Run again',
        runRunning: 'Running',
        runPreflight: 'Checking the environment…',
        runUnavailable: 'Run controls are unavailable in this window.',
        runStarted: 'Run started. Progress is recorded in the run manifest.',
        runFailed: 'The run could not start.',
        runDone: 'Run finished',
        runBlocked: 'Blocked',
        runScored: 'Scored',
        runSkipped: 'Skipped',
        runPending: 'Pending',
        runPreviewOnly: 'preview — not enabled',
        runPreview: 'preview',
        runReady: 'ready',
        runScope: 'Scope',
        runModel: 'Model',
        runChecks: 'Preflight blockers',
        runNoBlockers: 'No blocking preflight check.',
        runReason: 'Reason',
        runRefresh: 'Re-check',
        runStale: 'Environment changed? Re-check before the next run.',
        runPartialNote: 'Missing tasks or metrics stay visible as blocked/unscored; they are never converted to zero.',
        runResults: 'Native results',
        runViewTable: 'See the criteria table below.',
      },
      vi: {
        language: 'Ngôn ngữ',
        open: 'Bench harness',
        title: 'Bảng điểm harness',
        refresh: 'Làm mới',
        close: 'Đóng',
        loading: 'Đang tải…',
        empty: 'Chưa có kết quả. Nhờ agent chạy harness_bench_scan trên một session log.',
        error: 'Không đọc được dữ liệu trong cửa sổ này.',
        hint: 'Chạy harness_bench_scan rồi mở lại bảng này.',
        composite: 'Điểm tổng',
        tokens: 'Token',
        input: 'Đầu vào',
        cache: 'Cache',
        output: 'Đầu ra',
        total: 'Tổng',
        cost: 'Chi phí (ước tính)',
        calls: 'Lượt gọi',
        tools: 'Tool đã gọi',
        skills: 'Skill',
        plugins: 'Plugin',
        errors: 'Lỗi',
        topTools: 'Tool dùng nhiều',
        flags: 'Cảnh báo',
        report: 'Báo cáo',
        run: 'Lần chạy',
        tokensDimension: 'Token',
        logging: 'Ghi log',
        callsDimension: 'Lượt gọi',
        visualization: 'Trực quan',
        reproducibility: 'Tái lập',
        task: 'Nhiệm vụ',
        evidence: 'Bằng chứng harness',
        effectiveness: 'Hiệu quả harness',
        rules: 'Rules',
        agents: 'Agent',
        hooks: 'Hook',
        workflows: 'Workflow',
        contextDocs: 'Tài liệu context',
        consistency: 'Nhất quán',
        errorPrevention: 'Chống lỗi',
        repeatability: 'Lặp lại',
        automation: 'Tự động',
        evolution: 'Tiến hóa (git)',
        liveTitle: 'Trực tiếp · phiên này',
        liveSource: 'Bảng điểm của phiên này tại lượt kết thúc gần nhất',
        savedSource: 'Lần chạy đã lưu gần nhất',
        partial: 'ghi nhận một phần',
        liveWaiting: 'Số liệu trực tiếp cập nhật khi phiên đang chạy; bảng điểm đầy đủ hiện sau khi lượt đầu tiên kết thúc.',
        cacheHit: 'Tỉ lệ cache',
        context: 'Context',
        turnsSteps: 'Lượt / bước',
        pending: 'Tool đang chạy',
        alerts: 'Cảnh báo',
        noAlerts: 'Chưa có cảnh báo ngưỡng.',
        core: 'Core',
        skill: 'Skill',
        mcp: 'MCP',
        plugin: 'Plugin',
        subagent: 'Subagent',
        toolErrors: 'Tool lỗi',
        turnErrors: 'Lượt lỗi',
        turnErrorsHint: 'Lượt kết thúc với lỗi (API, hết hạn mức, đổi model); không phải tool lỗi',
        taskScore: 'Điểm task Q',
        taskSuccess: 'đạt',
        taskFailed: 'chưa đạt',
        taskFull: 'qua mọi case',
        gateFailed: 'trượt cổng an toàn',
        notGraded: 'Không chấm điểm',
        notGradedHint: 'Phiên chat không có task để kiểm tra kết quả nên chỉ có số liệu, không có điểm. Chạy task bằng harness_bench_run để có điểm Q.',
        figures: 'Số liệu phiên',
        turnsOk: 'Lượt xong',
        turnsFailed: 'Lượt lỗi',
        toolErrorRate: 'Tool lỗi',
        errorStreak: 'Chuỗi lỗi',
        freshTokens: 'Token mới',
        cacheHit: 'Cache hit',
        peakContext: 'Context đỉnh',
        capability: 'Năng lực harness',
        capabilityHint: 'Log của harness ghi lại được gì (token, call, logging…). Giống nhau với mọi phiên của một harness: để so harness, không để chấm phiên.',
        capabilityNote: 'Đặc tính của harness, không phải của phiên này.',
        declared: 'khai báo, không tính điểm',
        gaps: 'Log chưa ghi',
        sourceSession: "Phiên này",
        sourceSaved: "Run đã lưu gần nhất",
        savedProject: "Audit project: repo được dựng harness tốt đến đâu (rules, skills, hooks…), không phải phiên này",
        savedSession: "Run phiên đã lưu",
        openCharts: "Biểu đồ",
        chartsTitle: "Biểu đồ Harness Bench",
        chartsGuide: "Token, context, lượt gọi tool và cảnh báo theo từng bước",
        chartTokens: "Token mỗi bước",
        chartContext: "Context đã dùng mỗi bước",
        chartCategories: "Lượt gọi tool theo loại",
        chartAlerts: "Cảnh báo trong lần chạy",
        chartsEmpty: "Biểu đồ hiện sau bước model đầu tiên có số liệu token.",
        hoverHint: "Rê chuột lên một bước để xem số liệu.",
        step: "Bước",
        turn: "lượt",
        cacheWrite: "Ghi cache",
        window: "cửa sổ",
        noWindow: "không rõ cửa sổ (so với đỉnh)",
        contextUsed: "Context đã dùng",
        thresholds: "Ngưỡng cảnh báo 80% / 95%",
        compaction: "Nén context",
        failed: "lỗi",
        warning: "cảnh báo",
        errorLabel: "lỗi",
        droppedPoints: "Số bước cũ không vẽ",
        other: "Khác",
        bench: "Bench",
        benchmarkCriteria: 'Kết quả task benchmark (agent + harness)',
        benchmarkCoverage: 'Độ phủ',
        benchmarkIncomplete: 'Độ phủ chưa đủ — đây không phải kết quả benchmark đầy đủ.',
        benchmarkCriterion: 'Tiêu chí',
        benchmarkValue: 'Kết quả',
        benchmarkUnit: 'Đơn vị',
        benchmarkBasis: 'Chỉ số / nguồn',
        benchmarkUnscored: 'Chưa chấm',
        benchmarkFailed: 'Lỗi khi chấm',
        benchmarkNotRun: 'Chưa chạy',
        benchmarkNotReported: 'Không có trong kết quả',
        runTitle: 'Chạy benchmark chính thức',
        runHint: 'Kiểm tra máy, chuẩn bị runner/dataset đã ghim còn thiếu, chạy evaluator chính thức của từng benchmark rồi đưa chỉ số gốc vào bảng dưới. Không có điểm tổng giữa các benchmark.',
        runAll: 'Chạy đánh giá',
        runSmoke: 'Chạy thử',
        runCancel: 'Huỷ',
        runAgain: 'Chạy lại',
        runRunning: 'Đang chạy',
        runPreflight: 'Đang kiểm tra môi trường…',
        runUnavailable: 'Không dùng được nút chạy trong cửa sổ này.',
        runStarted: 'Đã bắt đầu. Tiến độ được ghi vào manifest của lần chạy.',
        runFailed: 'Không bắt đầu được lần chạy.',
        runDone: 'Đã xong',
        runBlocked: 'Bị chặn',
        runScored: 'Đã chấm',
        runSkipped: 'Bỏ qua',
        runPending: 'Chờ',
        runPreviewOnly: 'preview — chưa bật',
        runPreview: 'preview',
        runReady: 'sẵn sàng',
        runScope: 'Phạm vi',
        runModel: 'Model',
        runChecks: 'Điểm chặn trước khi chạy',
        runNoBlockers: 'Không có kiểm tra nào chặn.',
        runReason: 'Lý do',
        runRefresh: 'Kiểm tra lại',
        runStale: 'Môi trường đã đổi? Kiểm tra lại trước lần chạy sau.',
        runPartialNote: 'Task hoặc metric thiếu vẫn hiện là bị chặn/chưa chấm; không bao giờ đổi thành 0.',
        runResults: 'Kết quả gốc',
        runViewTable: 'Xem bảng tiêu chí bên dưới.',
      },
    };

    const STYLES = `
.hb-root{display:flex;flex-direction:column;gap:6px;width:100%;font-size:13px}
.hb-pill{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:999px;padding:4px 10px;font:inherit;font-size:12px;cursor:pointer}
.hb-pill:hover{background:var(--dsw-alias-bg-layer-2)}
.hb-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.hb-glyph{width:14px;height:14px;flex:none}
.hb-badge{font-variant-numeric:tabular-nums;font-weight:600;color:var(--dsw-alias-label-secondary)}
.hb-panel{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:12px;max-height:58vh;overflow:auto}
.hb-popup{position:fixed;top:96px;right:20px;z-index:1000;width:min(440px,calc(100vw - 40px));max-height:calc(100vh - 140px);box-sizing:border-box;box-shadow:0 12px 32px rgba(0,0,0,.28);animation:hb-pop .14s ease-out}
@keyframes hb-pop{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.hb-popup{animation:none}}
.hb-segbar{display:inline-flex;align-self:flex-start;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:2px;gap:2px}
.hb-seg-btn{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;padding:3px 10px;border-radius:6px;cursor:pointer}
.hb-seg-btn.is-on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}
.hb-seg-btn:disabled{opacity:.45;cursor:default}
.hb-panel>*,.hb-tab>*{flex-shrink:0}
.hb-chip-warn{color:var(--dsw-alias-state-warn-primary)}
.hb-head{display:flex;align-items:flex-start;gap:8px;justify-content:space-between}
.hb-head-text{display:flex;flex-direction:column;gap:2px;min-width:0}
.hb-title{font-weight:600;color:var(--dsw-alias-label-primary)}
.hb-sub{color:var(--dsw-alias-label-secondary);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hb-actions{display:flex;gap:4px;flex:none}
.hb-icon{border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:6px;padding:2px 6px;font:inherit;font-size:12px;cursor:pointer}
.hb-icon:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.hb-hero{display:flex;align-items:baseline;gap:10px}
.hb-score{font-size:30px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);line-height:1}
.hb-grade{font-size:13px;color:var(--dsw-alias-label-secondary)}
.hb-hero-text{font-size:18px;font-weight:700;color:var(--dsw-alias-label-primary);line-height:1.2}
.hb-section{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.hb-section b{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.hb-cap{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 8px}
.hb-cap>summary{cursor:pointer;list-style:none;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.hb-cap-head{display:inline-flex;width:calc(100% - 14px);justify-content:space-between;align-items:baseline;gap:8px}
.hb-cap>summary::-webkit-details-marker{display:none}
.hb-cap>summary::before{content:'▸';margin-right:4px}
.hb-cap[open]>summary::before{content:'▾'}
.hb-cap>summary b{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.hb-cap-body{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.hb-gaps{margin:0;padding-left:16px;color:var(--dsw-alias-label-secondary);font-size:12px;display:flex;flex-direction:column;gap:2px}
.hb-cell-bad .hb-cell-value{color:var(--dsw-alias-state-error-primary)}
.hb-dims{display:flex;flex-direction:column;gap:6px}
.hb-dim{display:grid;grid-template-columns:120px 1fr 44px;align-items:center;gap:8px}
.hb-dim-label{color:var(--dsw-alias-label-secondary);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hb-track{display:block;height:6px;border-radius:3px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.hb-fill{display:block;height:6px;border-radius:3px;max-width:100%}
.hb-dim-score{text-align:right;font-variant-numeric:tabular-nums;font-weight:600;color:var(--dsw-alias-label-primary)}
.hb-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:6px}
.hb-cell{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 8px;display:flex;flex-direction:column;gap:2px;background:var(--dsw-alias-bg-base)}
.hb-cell-label{font-size:11px;color:var(--dsw-alias-label-secondary)}
.hb-cell-value{font-variant-numeric:tabular-nums;font-weight:600;color:var(--dsw-alias-label-primary)}
.hb-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.hb-chip{border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:2px 8px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.hb-note{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}
.hb-flags{display:flex;flex-direction:column;gap:4px;margin:0;padding:0;list-style:none}
.hb-flag{color:var(--dsw-alias-state-warn-primary);font-size:12px}
.hb-link{color:var(--dsw-alias-brand-primary);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hb-loading{color:var(--dsw-alias-label-secondary);font-size:12px}
.hb-err{color:var(--dsw-alias-state-error-primary);font-size:12px}
.hb-live{display:flex;flex-direction:column;gap:8px;border-bottom:1px solid var(--dsw-alias-border-l1);padding-bottom:10px}
.hb-live-head{display:flex;align-items:center;gap:8px;min-width:0}
.hb-dot{width:8px;height:8px;border-radius:50%;flex:none;display:inline-block}
.hb-tab{padding:12px 14px;gap:12px;height:100%;overflow:auto;box-sizing:border-box}
.hb-open-charts{align-self:flex-start;border-color:var(--dsw-alias-border-l1)}
.hb-viz{--hb-s1:#257de0;--hb-s2:#f47230;--hb-s3:#00b894;--hb-s4:#f2a600;--hb-s5:#ee7fac;--hb-grid:#e7e7e7;--hb-axis:#c2c2c2;--hb-warn:#fbb315;--hb-crit:#dc3c3d;display:flex;flex-direction:column;gap:14px}
body[data-ds-dark-theme] .hb-viz{--hb-s1:#338ced;--hb-s2:#e76624;--hb-s3:#00a888;--hb-s4:#d28e05;--hb-s5:#e24d8b;--hb-grid:#303030;--hb-axis:#474747}
.hb-fig{margin:0;display:flex;flex-direction:column;gap:6px}
.hb-fig-title{display:flex;justify-content:space-between;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.hb-fig-max{font-weight:400;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.hb-readout{font-size:11px;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;min-height:16px;position:sticky;top:0;background:var(--dsw-alias-bg-layer-1);padding:2px 0;z-index:1}
.hb-muted{color:var(--dsw-alias-label-secondary)}
.hb-cols{display:flex;align-items:flex-end;gap:2px;height:96px;border-bottom:1px solid var(--hb-axis)}
.hb-col{flex:1 1 0;max-width:24px;height:100%;display:flex;align-items:flex-end;cursor:default;outline:none;border-radius:4px 4px 0 0}
.hb-col.is-hover,.hb-col:focus-visible{background:var(--hb-grid)}
.hb-stack{width:100%;display:flex;flex-direction:column-reverse;gap:1px;border-radius:4px 4px 0 0;overflow:hidden;min-height:1px}
.hb-seg{display:block;flex-basis:0;min-height:1px}
.hb-legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.hb-key{display:inline-flex;align-items:center;gap:5px}
.hb-key i{width:10px;height:10px;border-radius:3px;display:inline-block}
.hb-key i.is-dash{height:0;border-top:2px dashed var(--hb-warn);border-radius:0}
.hb-key i.is-compaction{width:2px;height:10px;background:var(--dsw-alias-label-secondary);border-radius:0}
.hb-area{position:relative;height:96px;border-bottom:1px solid var(--hb-axis)}
.hb-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.hb-line{fill:none;stroke:var(--hb-s1);stroke-width:2;stroke-linejoin:round}
.hb-limit{stroke:var(--hb-warn);stroke-width:1;stroke-dasharray:4 3}
.hb-limit.is-crit{stroke:var(--hb-crit)}
.hb-compaction{stroke:var(--dsw-alias-label-secondary);stroke-width:1}
.hb-cross{stroke:var(--hb-axis);stroke-width:1}
.hb-dotmark{position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:var(--hb-s1);box-shadow:0 0 0 2px var(--dsw-alias-bg-layer-1);pointer-events:none}
.hb-limit-label{position:absolute;right:0;transform:translateY(-110%);font-size:10px;color:var(--dsw-alias-label-secondary)}
.hb-hits{position:absolute;inset:0;display:flex}
.hb-hits span{flex:1 1 0}
.hb-share{display:flex;gap:2px;height:8px}
.hb-share-seg{display:block;flex-basis:0;border-radius:4px;min-width:4px}
.hb-table{width:100%;border-collapse:collapse;font-size:12px;color:var(--dsw-alias-label-primary)}
.hb-table td{padding:2px 0;border-bottom:1px solid var(--hb-grid)}
.hb-num{text-align:right;font-variant-numeric:tabular-nums;padding-left:8px}
.hb-swatch{width:8px;height:8px;border-radius:2px;display:inline-block;margin-right:6px}
.hb-fail{color:var(--hb-crit)}
.hb-warnmark{color:var(--hb-warn)}
.hb-axis{position:relative;height:18px;border-bottom:1px solid var(--hb-axis);margin:0 6px}
.hb-pin{position:absolute;bottom:2px;transform:translateX(-50%);font-size:11px;line-height:1;cursor:default}
.hb-pin.is-warn{color:var(--hb-warn)}
.hb-pin.is-crit{color:var(--hb-crit)}
.hb-alert{font-size:12px;color:var(--dsw-alias-label-primary)}
.hb-run{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px;background:var(--dsw-alias-bg-base)}
.hb-run-head{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.hb-run-title{font-weight:600;color:var(--dsw-alias-label-primary);font-size:12px}
.hb-run-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.hb-btn{border:1px solid var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-inverse, #fff);border-radius:7px;padding:4px 10px;font:inherit;font-size:12px;font-weight:600;cursor:pointer}
.hb-btn:hover{filter:brightness(1.05)}
.hb-btn:disabled{opacity:.5;cursor:default;filter:none}
.hb-btn-ghost{background:transparent;color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l1);font-weight:400}
.hb-run-note{margin:0;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.5}
.hb-run-row{display:grid;grid-template-columns:1fr auto;gap:2px 8px;align-items:baseline}
.hb-run-name{color:var(--dsw-alias-label-primary);font-size:12px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hb-run-status{font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.hb-run-reason{grid-column:1/-1;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.45;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
.hb-run-checks{margin:0;padding-left:16px;color:var(--dsw-alias-state-warn-primary);font-size:11px;display:flex;flex-direction:column;gap:2px}
.hb-badge-ok{color:var(--dsw-alias-state-success-primary)}
.hb-badge-warn{color:var(--dsw-alias-state-warn-primary)}
.hb-badge-bad{color:var(--dsw-alias-state-error-primary)}
.hb-meta{display:flex;gap:8px;flex-wrap:wrap;font-size:11px;color:var(--dsw-alias-label-secondary)}
.hb-meta b{color:var(--dsw-alias-label-primary);font-weight:600}
`;

    function isVietnamese() {
      try {
        return String(navigator.language || '').toLowerCase().startsWith('vi');
      } catch {
        return false;
      }
    }

    function makeTranslator(ctx) {
      const dictionary = () => (isVietnamese() ? STRINGS.vi : STRINGS.en);
      try {
        if (ctx.locale && typeof ctx.locale.register === 'function' && typeof ctx.locale.bind === 'function') {
          const disposeEn = ctx.locale.register('harness-bench', 'en', STRINGS.en);
          const disposeVi = ctx.locale.register('harness-bench', 'vi', STRINGS.vi);
          if (typeof ctx.effect === 'function') {
            ctx.effect(() => () => {
              for (const dispose of [disposeEn, disposeVi]) {
                try {
                  dispose?.();
                } catch {
                  /* already removed */
                }
              }
            });
          }
          const translate = ctx.locale.bind('harness-bench');
          return (key) => {
            try {
              const value = translate(key);
              if (typeof value === 'string' && value && value !== key) return value;
            } catch {
              /* fall through */
            }
            return dictionary()[key] ?? key;
          };
        }
      } catch {
        /* locale service unavailable */
      }
      return (key) => dictionary()[key] ?? key;
    }

    function scoreColor(score) {
      if (!Number.isFinite(score)) return 'var(--dsw-alias-state-idle-primary)';
      if (score >= 80) return 'var(--dsw-alias-state-success-primary)';
      if (score >= 60) return 'var(--dsw-alias-state-warn-primary)';
      return 'var(--dsw-alias-state-error-primary)';
    }

    function formatNumber(value) {
      if (!Number.isFinite(value)) return '—';
      return Math.round(value).toLocaleString();
    }

    const DIMENSION_LABEL_KEY = {
      task: 'task',
      tokens: 'tokensDimension',
      logging: 'logging',
      calls: 'callsDimension',
      visualization: 'visualization',
      reproducibility: 'reproducibility',
      evidence: 'evidence',
      effectiveness: 'effectiveness',
    };

    const CATEGORY_KEYS = ['core', 'skill', 'mcp', 'plugin', 'subagent'];

    function percent(value) {
      return Number.isFinite(value) ? `${Math.round(value * 100)}%` : '—';
    }

    function statusColor(status) {
      if (status === 'error') return 'var(--dsw-alias-state-error-primary)';
      if (status === 'warn') return 'var(--dsw-alias-state-warn-primary)';
      return 'var(--dsw-alias-state-success-primary)';
    }

    /** Live runtime figures from the harnessBench projection. */
    function LiveSection(props) {
      const { live, t, hideAlerts } = props;
      const usage = live.usage || {};
      const cells = [
        ['total', formatNumber(usage.total)],
        ['cacheHit', percent(live.cacheHitRate)],
        ['context', live.contextWindow ? `${percent(live.contextPressure)} · ${formatNumber(live.contextTokens)}` : formatNumber(live.contextTokens)],
        ['tools', formatNumber(live.calls)],
        ['errors', formatNumber(live.errors)],
        ['turnsSteps', `${formatNumber(live.turns)} / ${formatNumber(Math.max(live.steps || 0, Array.isArray(live.series) && live.series.length ? live.series[live.series.length - 1].n : 0))}`],
      ].map(([key, value]) =>
        h('div', { className: 'hb-cell', key }, h('span', { className: 'hb-cell-label' }, t(key)), h('span', { className: 'hb-cell-value' }, value)),
      );
      const categories = CATEGORY_KEYS.filter((key) => (live.byCategory || {})[key] > 0).map((key) =>
        h('span', { className: 'hb-chip', key }, `${t(key)}: ${formatNumber(live.byCategory[key])}`),
      );
      const skills = Object.entries(live.skills || {}).map(([name, count]) => h('span', { className: 'hb-chip', key: `s-${name}` }, `${name} ×${count}`));
      const alerts = Array.isArray(live.alerts) ? live.alerts.slice().reverse() : [];
      return h(
        'div',
        { className: 'hb-live' },
        h(
          'div',
          { className: 'hb-live-head' },
          h('span', { className: 'hb-dot', style: { background: statusColor(live.status) }, 'aria-hidden': true }),
          h('span', { className: 'hb-title' }, t('liveTitle')),
          h('span', { className: 'hb-sub' }, [live.model, live.pendingCalls > 0 ? `${t('pending')}: ${live.pendingCalls}` : null].filter(Boolean).join(' · ')),
        ),
        h('div', { className: 'hb-grid' }, cells),
        categories.length > 0 || skills.length > 0 ? h('div', { className: 'hb-row' }, categories, skills) : null,
        hideAlerts
          ? null
          : alerts.length > 0
          ? h(
              'ul',
              { className: 'hb-flags', 'aria-label': t('alerts') },
              alerts.map((alert, index) =>
                h('li', { className: 'hb-flag', key: `${alert.code}-${alert.seq}-${index}`, style: { color: statusColor(alert.severity) } }, alert.message),
              ),
            )
          : h('p', { className: 'hb-note' }, t('noAlerts')),
      );
    }

    // ---- Charts --------------------------------------------------------
    // Palette: validated categorical slots 1-5 (light + dark steps), status
    // colors reserved for alerts and errors. Text stays in DSH text tokens.
    const TOKEN_SERIES = [
      { key: 'cacheRead', label: 'cache', color: 'var(--hb-s1)' },
      { key: 'fresh', label: 'input', color: 'var(--hb-s2)' },
      { key: 'cacheWrite', label: 'cacheWrite', color: 'var(--hb-s3)' },
      { key: 'output', label: 'output', color: 'var(--hb-s4)' },
    ];
    const CATEGORY_COLORS = { core: 'var(--hb-s1)', skill: 'var(--hb-s2)', mcp: 'var(--hb-s3)', plugin: 'var(--hb-s4)', subagent: 'var(--hb-s5)' };

    function compactNumber(value) {
      if (!Number.isFinite(value)) return '—';
      if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
      if (value >= 1e4) return `${Math.round(value / 1e3)}k`;
      if (value >= 1e3) return `${(value / 1e3).toFixed(1)}k`;
      return String(Math.round(value));
    }

    function pointParts(point) {
      return { cacheRead: point.cacheRead, fresh: point.input, cacheWrite: point.cacheWrite, output: point.output };
    }

    /** Readout for the hovered step, shared by the token and context charts. */
    function Readout(props) {
      const { point, contextWindow, t } = props;
      if (!point) return h('div', { className: 'hb-readout hb-muted' }, t('hoverHint'));
      const parts = [
        `${t('step')} ${point.n} (${t('turn')} ${point.turn})`,
        `${t('input')} ${formatNumber(point.input)}`,
        `${t('cache')} ${formatNumber(point.cacheRead)}`,
        `${t('output')} ${formatNumber(point.output)}`,
        `${t('context')} ${contextWindow ? percent(point.context / contextWindow) : formatNumber(point.context)}`,
        `${t('tools')} ${point.calls}${point.errors ? ` · ${t('errors')} ${point.errors}` : ''}`,
      ];
      if (point.compaction) parts.push(t('compaction'));
      return h('div', { className: 'hb-readout', 'aria-live': 'polite' }, parts.join(' · '));
    }

    /** 1. Stacked columns: tokens per model step. */
    function TokenChart(props) {
      const { series, hover, setHover, t } = props;
      const max = Math.max(1, ...series.map((point) => point.input + point.cacheRead + point.cacheWrite + point.output));
      return h(
        'figure',
        { className: 'hb-fig' },
        h('figcaption', { className: 'hb-fig-title' }, t('chartTokens'), h('span', { className: 'hb-fig-max' }, `max ${compactNumber(max)}`)),
        h(
          'div',
          { className: 'hb-cols', role: 'img', 'aria-label': t('chartTokens'), onMouseLeave: () => setHover(null) },
          series.map((point, index) => {
            const parts = pointParts(point);
            const total = point.input + point.cacheRead + point.cacheWrite + point.output;
            return h(
              'div',
              {
                key: point.n,
                className: `hb-col${hover === index ? ' is-hover' : ''}`,
                onMouseEnter: () => setHover(index),
                onFocus: () => setHover(index),
                tabIndex: 0,
                'aria-label': `${t('step')} ${point.n}: ${formatNumber(total)}`,
              },
              h(
                'div',
                { className: 'hb-stack', style: { height: `${Math.max(1, (total / max) * 100)}%` } },
                TOKEN_SERIES.filter((serie) => parts[serie.key] > 0).map((serie) =>
                  h('span', { key: serie.key, className: 'hb-seg', style: { flexGrow: parts[serie.key], background: serie.color } }),
                ),
              ),
            );
          }),
        ),
        h(
          'div',
          { className: 'hb-legend' },
          TOKEN_SERIES.map((serie) => h('span', { key: serie.key, className: 'hb-key' }, h('i', { style: { background: serie.color } }), t(serie.label))),
        ),
      );
    }

    /** 2. Context footprint per step against the window, with thresholds and compactions. */
    function ContextChart(props) {
      const { series, contextWindow, hover, setHover, t } = props;
      const W = 1000;
      const H = 100;
      const scale = contextWindow || Math.max(1, ...series.map((point) => point.context));
      const x = (index) => (series.length === 1 ? W / 2 : (index / (series.length - 1)) * W);
      const y = (value) => H - Math.min(1, value / scale) * H;
      const points = series.map((point, index) => `${x(index).toFixed(1)},${y(point.context).toFixed(1)}`).join(' ');
      const marks = contextWindow ? [0.8, 0.95] : [];
      const hovered = hover !== null && series[hover] ? hover : null;
      return h(
        'figure',
        { className: 'hb-fig' },
        h(
          'figcaption',
          { className: 'hb-fig-title' },
          t('chartContext'),
          h('span', { className: 'hb-fig-max' }, contextWindow ? `${t('window')} ${compactNumber(contextWindow)}` : t('noWindow')),
        ),
        h(
          'div',
          { className: 'hb-area', onMouseLeave: () => setHover(null) },
          h(
            'svg',
            { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', className: 'hb-svg', role: 'img', 'aria-label': t('chartContext') },
            marks.map((mark) =>
              h('line', { key: mark, x1: 0, x2: W, y1: y(mark * scale), y2: y(mark * scale), className: mark >= 0.95 ? 'hb-limit is-crit' : 'hb-limit', vectorEffect: 'non-scaling-stroke' }),
            ),
            series.map((point, index) =>
              point.compaction ? h('line', { key: `c${point.n}`, x1: x(index), x2: x(index), y1: 0, y2: H, className: 'hb-compaction', vectorEffect: 'non-scaling-stroke' }) : null,
            ),
            hovered !== null ? h('line', { x1: x(hovered), x2: x(hovered), y1: 0, y2: H, className: 'hb-cross', vectorEffect: 'non-scaling-stroke' }) : null,
            h('polyline', { points, className: 'hb-line', vectorEffect: 'non-scaling-stroke' }),
          ),
          hovered !== null
            ? h('span', { className: 'hb-dotmark', style: { left: `${(x(hovered) / W) * 100}%`, top: `${y(series[hovered].context)}%` } })
            : null,
          marks.map((mark) => h('span', { key: mark, className: 'hb-limit-label', style: { top: `${y(mark * scale)}%` } }, `${Math.round(mark * 100)}%`)),
          // Hit strips wider than the line, one per step.
          h(
            'div',
            { className: 'hb-hits' },
            series.map((point, index) => h('span', { key: point.n, onMouseEnter: () => setHover(index) })),
          ),
        ),
        h(
          'div',
          { className: 'hb-legend' },
          h('span', { className: 'hb-key' }, h('i', { style: { background: 'var(--hb-s1)' } }), t('contextUsed')),
          contextWindow ? h('span', { className: 'hb-key' }, h('i', { className: 'is-dash' }), t('thresholds')) : null,
          series.some((point) => point.compaction) ? h('span', { className: 'hb-key' }, h('i', { className: 'is-compaction' }), t('compaction')) : null,
        ),
      );
    }

    /** 3. Tool calls by category, with their failures. */
    function CategoryChart(props) {
      const { byCategory, errorsByCategory, t } = props;
      const rows = Object.keys(CATEGORY_COLORS)
        .concat(['other', 'bench'])
        .filter((key) => (byCategory[key] || 0) > 0)
        .map((key) => ({ key, count: byCategory[key], errors: (errorsByCategory || {})[key] || 0 }));
      const total = rows.reduce((sum, row) => sum + row.count, 0);
      if (total === 0) return null;
      return h(
        'figure',
        { className: 'hb-fig' },
        h('figcaption', { className: 'hb-fig-title' }, t('chartCategories'), h('span', { className: 'hb-fig-max' }, `${formatNumber(total)} ${t('tools').toLowerCase()}`)),
        h(
          'div',
          { className: 'hb-share', role: 'img', 'aria-label': rows.map((row) => `${t(row.key)} ${row.count}`).join(', ') },
          rows.map((row) =>
            h('span', {
              key: row.key,
              className: 'hb-share-seg',
              title: `${t(row.key)}: ${row.count}${row.errors ? ` (${row.errors} ${t('failed')})` : ''}`,
              style: { flexGrow: row.count, background: CATEGORY_COLORS[row.key] || 'var(--hb-axis)' },
            }),
          ),
        ),
        h(
          'table',
          { className: 'hb-table' },
          h(
            'tbody',
            null,
            rows.map((row) =>
              h(
                'tr',
                { key: row.key },
                h('td', null, h('i', { className: 'hb-swatch', style: { background: CATEGORY_COLORS[row.key] || 'var(--hb-axis)' } }), t(row.key)),
                h('td', { className: 'hb-num' }, formatNumber(row.count)),
                h('td', { className: 'hb-num' }, `${Math.round((row.count / total) * 100)}%`),
                h('td', { className: 'hb-num' }, row.errors ? h('span', { className: 'hb-fail' }, `✕ ${row.errors} ${t('failed')}`) : h('span', { className: 'hb-muted' }, '—')),
              ),
            ),
          ),
        ),
      );
    }

    /** 4. Alerts placed on the step axis. */
    function AlertTimeline(props) {
      const { alerts, steps, t } = props;
      if (!alerts || alerts.length === 0) return h('p', { className: 'hb-note' }, t('noAlerts'));
      const span = Math.max(1, steps - 1);
      return h(
        'figure',
        { className: 'hb-fig' },
        h('figcaption', { className: 'hb-fig-title' }, t('chartAlerts'), h('span', { className: 'hb-fig-max' }, `${alerts.length}`)),
        h(
          'div',
          { className: 'hb-axis' },
          alerts.map((alert, index) =>
            h(
              'span',
              {
                key: `${alert.code}-${alert.seq}-${index}`,
                className: `hb-pin ${alert.severity === 'error' ? 'is-crit' : 'is-warn'}`,
                style: { left: `${steps > 1 ? ((Math.max(1, alert.point || 1) - 1) / span) * 100 : 50}%` },
                title: `${t('step')} ${alert.point || '—'} · ${alert.message}`,
              },
              alert.severity === 'error' ? '●' : '▲',
            ),
          ),
        ),
        h(
          'ul',
          { className: 'hb-flags' },
          alerts
            .slice()
            .reverse()
            .map((alert, index) =>
              h(
                'li',
                { className: 'hb-alert', key: `${alert.code}-${alert.seq}-${index}` },
                h('span', { className: alert.severity === 'error' ? 'hb-fail' : 'hb-warnmark' }, alert.severity === 'error' ? `● ${t('errorLabel')}` : `▲ ${t('warning')}`),
                h('span', { className: 'hb-muted' }, ` ${t('step')} ${alert.point || '—'} · `),
                alert.message,
              ),
            ),
        ),
      );
    }

    /** All four charts over one timeline (live view or a saved scorecard's timeline). */
    function Charts(props) {
      const { timeline, t } = props;
      const [hover, setHover] = useState(null);
      const series = (timeline && Array.isArray(timeline.series) && timeline.series) || [];
      if (series.length === 0) return h('p', { className: 'hb-note' }, t('chartsEmpty'));
      const index = hover !== null && hover < series.length ? hover : null;
      return h(
        'div',
        { className: 'hb-viz' },
        h(Readout, { point: index !== null ? series[index] : null, contextWindow: timeline.contextWindow, t }),
        h(TokenChart, { series, hover: index, setHover, t }),
        h(ContextChart, { series, contextWindow: timeline.contextWindow, hover: index, setHover, t }),
        h(CategoryChart, { byCategory: timeline.byCategory || {}, errorsByCategory: timeline.errorsByCategory || {}, t }),
        h(AlertTimeline, { alerts: timeline.alerts || [], steps: series.length ? series[series.length - 1].n : 0, t }),
        timeline.droppedPoints > 0 ? h('p', { className: 'hb-note' }, `${t('droppedPoints')}: ${timeline.droppedPoints}`) : null,
      );
    }

    function Panel(props) {
      const [language, setLanguage] = useState(() => {
        try {
          const saved = window.localStorage.getItem('harness-bench-language');
          if (saved === 'vi' || saved === 'en') return saved;
        } catch {
          /* storage may be unavailable */
        }
        return isVietnamese() ? 'vi' : 'en';
      });
      const t = (key) => STRINGS[language][key] ?? props.t(key);
      const inTab = props.mode === 'tab';
      // The dock opens a floating popup at the right edge; the right-sidebar
      // tab stays available from the sidebar's own tab menu.
      const sidebar = false;
      const [open, setOpen] = useState(false);
      const [loading, setLoading] = useState(false);
      const [error, setError] = useState(null);
      const [savedCard, setSavedCard] = useState(null);
      const [liveCard, setLiveCard] = useState(null);
      const [benchmarkCards, setBenchmarkCards] = useState([]);
      const [benchmarkCatalog, setBenchmarkCatalog] = useState([]);
      const [runStatus, setRunStatus] = useState(null);
      const [preflight, setPreflight] = useState(null);
      const [runBusy, setRunBusy] = useState(false);
      const [runError, setRunError] = useState(null);
      // Which result is shown: this session's runtime scorecard, or the latest
      // saved run (which may be a project audit or another session).
      const [source, setSource] = useState('session');
      const base = (typeof window !== 'undefined' && window.__HARNESS_BENCH_API__) || '/harness-bench/api';
      const apiToken = (typeof window !== 'undefined' && window.__HARNESS_BENCH_TOKEN__) || '';

      // Live figures ride the `harnessBench` projection: the session-scope slot
      // kit supplies useProjection, so values update with every committed event.
      const live = typeof props.useProjection === 'function' ? props.useProjection('harnessBench') : undefined;
      const sessionId = props.sessionId == null ? null : String(props.sessionId);
      const liveTurns = live && Number.isFinite(live.turns) ? live.turns : -1;

      const loadSaved = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
          const response = await fetch(`${base}/latest`, { headers: { accept: 'application/json' } });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const payload = await response.json();
          setSavedCard(payload && payload.empty === false ? payload.scorecard : null);
        } catch (cause) {
          setError(t('error'));
          setSavedCard(null);
        } finally {
          setLoading(false);
        }
      }, [base, t]);

      const loadBenchmark = useCallback(async () => {
        try {
          const [resultsResponse, criteriaResponse] = await Promise.all([
            fetch(`${base}/benchmark-latest`, { headers: { accept: 'application/json' } }),
            fetch(`${base}/benchmark-criteria`, { headers: { accept: 'application/json' } }),
          ]);
          if (resultsResponse.ok) {
            const payload = await resultsResponse.json();
            setBenchmarkCards(payload && payload.empty === false && Array.isArray(payload.scorecards) ? payload.scorecards : []);
          }
          if (criteriaResponse.ok) {
            const payload = await criteriaResponse.json();
            setBenchmarkCatalog(Array.isArray(payload?.criteria) ? payload.criteria : []);
          }
        } catch {
          /* Native benchmark results are optional until an evaluator produces one. */
        }
      }, [base]);

      // The Host rescores a live session at each turn end; fetch it when the
      // projected turn count moves (and on open), not on a timer.
      const loadRunStatus = useCallback(async () => {
        try {
          const response = await fetch(`${base}/benchmark-run`, { headers: { accept: 'application/json' } });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          setRunStatus(await response.json());
        } catch {
          setRunError(t('runUnavailable'));
        }
      }, [base, t]);

      const loadPreflight = useCallback(async (refresh = false) => {
        try {
          const response = await fetch(`${base}/benchmark-preflight${refresh ? '?refresh=1' : ''}`, { headers: { accept: 'application/json' } });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          setPreflight(await response.json());
        } catch {
          setPreflight(null);
        }
      }, [base]);

      const startRun = useCallback(
        async (scope) => {
          if (!apiToken) {
            setRunError(t('runUnavailable'));
            return;
          }
          setRunBusy(true);
          setRunError(null);
          try {
            const response = await fetch(`${base}/benchmark-run`, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json', 'x-harness-bench-token': apiToken },
              body: JSON.stringify({ scope }),
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
            setRunStatus((current) => ({ ...(current || {}), running: true, run: payload.run }));
          } catch (cause) {
            setRunError(`${t('runFailed')} ${String(cause?.message ?? cause)}`);
          } finally {
            setRunBusy(false);
          }
        },
        [apiToken, base, t],
      );

      const cancelRun = useCallback(async () => {
        if (!apiToken) return;
        setRunBusy(true);
        try {
          await fetch(`${base}/benchmark-run/cancel`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json', 'x-harness-bench-token': apiToken },
            body: '{}',
          });
          await loadRunStatus();
        } catch (cause) {
          setRunError(String(cause?.message ?? cause));
        } finally {
          setRunBusy(false);
        }
      }, [apiToken, base, loadRunStatus]);

      const loadLive = useCallback(async () => {
        if (!sessionId) return;
        try {
          const response = await fetch(`${base}/live`, { headers: { accept: 'application/json' } });
          if (!response.ok) return;
          const payload = await response.json();
          const row = (payload.sessions || []).find((entry) => entry.sessionId === sessionId);
          setLiveCard(row && row.scorecard ? Object.assign({}, row.scorecard, { partial: row.partial }) : null);
        } catch {
          /* live route unavailable: keep the saved view */
        }
      }, [base, sessionId]);

      const load = useCallback(() => {
        loadSaved();
        loadLive();
        loadBenchmark();
        loadRunStatus();
        loadPreflight();
      }, [loadSaved, loadLive, loadBenchmark, loadRunStatus, loadPreflight]);

      useEffect(() => {
        loadSaved();
        loadLive();
        loadBenchmark();
      }, [loadSaved, loadLive, loadBenchmark]);

      // Run controls live in the popup/tab, so their heavier probes start only
      // when the surface is actually opened, not on every composer mount.
      useEffect(() => {
        if (!open && !inTab) return;
        loadRunStatus();
        loadPreflight();
      }, [open, inTab, loadRunStatus, loadPreflight]);

      useEffect(() => {
        if (!runStatus?.running || (!open && !inTab)) return undefined;
        const timer = setInterval(loadRunStatus, 2000);
        return () => clearInterval(timer);
      }, [runStatus?.running, open, inTab, loadRunStatus]);

      useEffect(() => {
        const state = runStatus?.run?.state;
        if (state === 'completed' || state === 'failed') {
          loadBenchmark();
          loadPreflight();
        }
      }, [runStatus?.run?.state, runStatus?.run?.runId, loadBenchmark, loadPreflight]);

      useEffect(() => {
        if (liveTurns < 1) return undefined;
        // Rescoring is deferred one tick on the Host after turn/end.
        const timer = setTimeout(loadLive, 400);
        return () => clearTimeout(timer);
      }, [liveTurns, loadLive]);

      const showSaved = source === 'saved' || !liveCard;
      const scorecard = showSaved ? savedCard : liveCard;

      useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
      }, [open]);

      const toggle = useCallback(() => {
        if (sidebar) props.openCharts.toggle();
        else setOpen((value) => !value);
      }, [sidebar, props.openCharts]);
      const scoreKind = scorecard && scorecard.composite ? scorecard.composite.kind : null;
      const headline = !scorecard
        ? ''
        : scoreKind === 'task'
          ? `Q ${scorecard.composite.score}`
          : scoreKind === 'observed'
            ? ''
            : `${scorecard.composite.score} (${scorecard.composite.grade})`;

      const body = [];
      if (live) body.push(h(LiveSection, { key: 'live', live, t, hideAlerts: Array.isArray(live.series) && live.series.length > 0 }));
      const chartTimeline = live && Array.isArray(live.series) && live.series.length > 0 ? live : savedCard && savedCard.timeline;
      const charts = chartTimeline ? h(Charts, { key: 'charts', timeline: chartTimeline, t }) : null;
      if (liveCard || savedCard) {
        const tab = (id, label, enabled) =>
          h('button', { type: 'button', key: id, className: 'hb-seg-btn' + ((id === 'saved') === showSaved ? ' is-on' : ''), disabled: !enabled, 'aria-pressed': (id === 'saved') === showSaved, onClick: () => setSource(id) }, label);
        body.push(h('div', { className: 'hb-segbar', role: 'group', key: 'switch' }, tab('session', t('sourceSession'), Boolean(liveCard)), tab('saved', t('sourceSaved'), Boolean(savedCard))));
        const note = showSaved
          ? savedCard
            ? (savedCard.mode === 'project' ? t('savedProject') : t('savedSession')) + (savedCard.createdAt ? ' · ' + new Date(savedCard.createdAt).toLocaleString() : '')
            : ''
          : t('liveSource') + (liveCard.partial ? ' · ' + t('partial') : '');
        if (note) body.push(h('div', { className: 'hb-sub', key: 'source' }, note));
      }
      if (loading && !scorecard) body.push(h('p', { className: 'hb-loading', key: 'loading' }, t('loading')));
      else if (error && !scorecard && !live) {
        body.push(h('p', { className: 'hb-err', key: 'error' }, error));
        body.push(h('p', { className: 'hb-note', key: 'hint' }, t('hint')));
      } else if (!scorecard) body.push(h('p', { className: 'hb-note', key: 'empty' }, t(live ? 'liveWaiting' : 'empty')));
      else {
        const totals = scorecard.totals || {};
        const usage = totals.usage || {};
        const callEvidence = (scorecard.dimensions && scorecard.dimensions.calls && scorecard.dimensions.calls.evidence) || {};

        const composite = scorecard.composite || {};
        if (scoreKind === 'task') {
          const tags = [composite.success ? t('taskSuccess') : t('taskFailed')];
          if (composite.full) tags.push(t('taskFull'));
          if (Array.isArray(composite.failedGates) && composite.failedGates.length > 0) tags.push(t('gateFailed'));
          body.push(
            h(
              'div',
              { className: 'hb-hero', key: 'hero' },
              h('span', { className: 'hb-score', style: { color: scoreColor(composite.score) } }, composite.score),
              h('span', { className: 'hb-grade' }, `/ 100 · ${t('taskScore')} · ${tags.join(' · ')}`),
            ),
          );
        } else if (scoreKind === 'observed') {
          body.push(h('div', { className: 'hb-hero', key: 'hero', title: t('notGradedHint') }, h('span', { className: 'hb-hero-text' }, t('notGraded'))));
          body.push(h('p', { className: 'hb-note', key: 'hero-note' }, t('notGradedHint')));
        } else {
          body.push(
            h(
              'div',
              { className: 'hb-hero', key: 'hero' },
              h('span', { className: 'hb-score', style: { color: scoreColor(composite.score) } }, composite.score),
              h('span', { className: 'hb-grade' }, `/ 100 · ${composite.grade} · ${t('composite')}`),
            ),
          );
        }

        const figures = scorecard.figures;
        if (figures) {
          const pct = (value) => (Number.isFinite(value) ? `${Math.round(value * 1000) / 10}%` : '—');
          const figureCells = [
            ['turnsOk', formatNumber(figures.turnsCompleted), false],
            ['turnsFailed', formatNumber(figures.turnsFailed), figures.turnsFailed > 0],
            ['toolErrorRate', Number.isFinite(figures.toolErrorRate) ? `${formatNumber(figures.toolErrors)} · ${pct(figures.toolErrorRate)}` : formatNumber(figures.toolErrors), figures.toolErrors > 0],
            ['errorStreak', formatNumber(figures.maxErrorStreak), figures.maxErrorStreak >= 3],
            ['freshTokens', formatNumber(figures.freshTokens), false],
            ['cacheHit', pct(figures.cacheHitRate), false],
            ['peakContext', pct(figures.contextPressure), Number.isFinite(figures.contextPressure) && figures.contextPressure >= 0.8],
          ].map(([key, value, bad]) =>
            h(
              'div',
              { className: 'hb-cell' + (bad ? ' hb-cell-bad' : ''), key },
              h('span', { className: 'hb-cell-label' }, t(key)),
              h('span', { className: 'hb-cell-value' }, value),
            ),
          );
          body.push(h('div', { className: 'hb-section', key: 'figures-title' }, t('figures')));
          body.push(h('div', { className: 'hb-grid', key: 'figures' }, figureCells));
        }

        const dimensions = h(
          'div',
          { className: 'hb-dims', key: 'dims' },
          Object.entries(scorecard.dimensions || {}).filter(([id]) => !(scoreKind && id === 'task')).map(([id, dimension]) => {
            const score = Number.isFinite(dimension.score) ? dimension.score : 0;
            return h(
              'div',
              { className: 'hb-dim', key: id },
              h('span', { className: 'hb-dim-label', title: dimension.label }, t(DIMENSION_LABEL_KEY[id] || id)),
              h(
                'span',
                { className: 'hb-track', role: 'img', 'aria-label': `${t(DIMENSION_LABEL_KEY[id] || id)} ${score}` },
                h('span', { className: 'hb-fill', style: { width: Number.isFinite(dimension.score) ? `${Math.max(2, score)}%` : '0%', background: scoreColor(score) } }),
              ),
              h(
                'span',
                { className: 'hb-dim-score', title: scorecard.capability && !dimension.weight ? t('declared') : undefined },
                Number.isFinite(dimension.score) ? (scorecard.capability && !dimension.weight ? '*' : '') + dimension.score : '—',
              ),
            );
          }),
        );
        // Failed or partial checks, from the compact live card (gaps) or a full saved card (checks).
        const gapItems = [];
        for (const [id, dimension] of Object.entries(scorecard.dimensions || {})) {
          if (id === 'task' || !dimension.weight) continue;
          const list = Array.isArray(dimension.gaps)
            ? dimension.gaps
            : (dimension.checks || []).filter((item) => item.status === 'fail' || item.status === 'warn');
          for (const item of list) gapItems.push(h('li', { key: id + item.id, title: item.detail || '' }, item.label));
        }

        const cells = [
          ['input', usage.input],
          ['cache', usage.cacheRead],
          ['output', usage.output],
          ['total', usage.total],
          ['cost', `$${Number.isFinite(totals.costUsd) ? totals.costUsd.toFixed(4) : '—'}`],
        ].map(([key, value]) =>
          h(
            'div',
            { className: 'hb-cell', key },
            h('span', { className: 'hb-cell-label' }, t(key)),
            h('span', { className: 'hb-cell-value' }, typeof value === 'number' ? formatNumber(value) : value),
          ),
        );

        if (scorecard.capability) {
          body.push(
            h(
              'details',
              { className: 'hb-cap', key: 'capability', title: t('capabilityHint') },
              h(
                'summary',
                null,
                h('span', { className: 'hb-cap-head' }, h('span', null, t('capability')),
                h('b', null, Number.isFinite(scorecard.capability.score) ? `${scorecard.capability.score} / 100` : '—')),
              ),
              h(
                'div',
                { className: 'hb-cap-body' },
                h('p', { className: 'hb-note' }, `${t('capabilityNote')} * = ${t('declared')}.`),
                dimensions,
                gapItems.length > 0 ? h('div', { className: 'hb-section' }, t('gaps')) : null,
                gapItems.length > 0 ? h('ul', { className: 'hb-gaps' }, gapItems) : null,
              ),
            ),
          );
        } else {
          body.push(dimensions);
        }
        const isProject = scorecard.mode === 'project';
        if (!isProject) {
          body.push(h('div', { className: 'hb-grid', key: 'tokens' }, cells));
          body.push(
            h(
              'div',
              { className: 'hb-row', key: 'calls' },
              h('span', { className: 'hb-chip' }, `${t('tools')}: ${formatNumber(totals.toolCalls)}`),
              h('span', { className: 'hb-chip' }, `${t('skills')}: ${formatNumber(totals.skillLoads)}`),
              h('span', { className: 'hb-chip' }, `${t('plugins')}: ${formatNumber(totals.pluginCalls)}`),
              // Error counts already sit in the session figures; older saved runs have none.
              figures
                ? null
                : Number.isFinite(totals.toolErrors)
                  ? h('span', { className: 'hb-chip', key: 'te' }, `${t('toolErrors')}: ${formatNumber(totals.toolErrors)}`)
                  : h('span', { className: 'hb-chip', key: 'e' }, `${t('errors')}: ${formatNumber(totals.errorCount)}`),
              !figures && totals.turnErrors > 0 ? h('span', { className: 'hb-chip hb-chip-warn', key: 'tu', title: t('turnErrorsHint') }, `${t('turnErrors')}: ${formatNumber(totals.turnErrors)}`) : null,
            ),
          );
          if (Array.isArray(callEvidence.topTools) && callEvidence.topTools.length > 0) {
            body.push(
              h(
                'div',
                { className: 'hb-row', key: 'top' },
                h('span', { className: 'hb-cell-label' }, `${t('topTools')}:`),
                callEvidence.topTools.slice(0, 6).map((entry) => h('span', { className: 'hb-chip', key: entry.name }, `${entry.name} ×${entry.count}`)),
              ),
            );
          }
        } else {
          const inventory = [
            ['rules', totals.rules],
            ['skills', totals.skills],
            ['agents', totals.agents],
            ['hooks', totals.hooks],
            ['workflows', totals.workflows],
            ['contextDocs', totals.contextDocs],
          ].map(([key, value]) =>
            h(
              'div',
              { className: 'hb-cell', key },
              h('span', { className: 'hb-cell-label' }, t(key)),
              h('span', { className: 'hb-cell-value' }, formatNumber(value)),
            ),
          );
          body.push(h('div', { className: 'hb-grid', key: 'inventory' }, inventory));
          const groups = (scorecard.dimensions && scorecard.dimensions.effectiveness && scorecard.dimensions.effectiveness.evidence && scorecard.dimensions.effectiveness.evidence.groups) || {};
          body.push(
            h(
              'div',
              { className: 'hb-row', key: 'groups' },
              ['consistency', 'errorPrevention', 'repeatability', 'automation', 'evolution'].map((key) =>
                h('span', { className: 'hb-chip', key }, `${t(key)}: ${groups[key] ?? '—'}`),
              ),
            ),
          );
        }

        if (Array.isArray(scorecard.flags) && scorecard.flags.length > 0) {
          body.push(
            h(
              'ul',
              { className: 'hb-flags', key: 'flags' },
              scorecard.flags.slice(0, 6).map((flag, index) => h('li', { className: 'hb-flag', key: `${flag.dimension}-${index}` }, `${flag.dimension}: ${flag.message}`)),
            ),
          );
        }

        if (scorecard.reportPath) {
          body.push(h('div', { className: 'hb-link', key: 'report', title: scorecard.reportPath }, `${t('report')}: ${scorecard.reportPath}`));
        }
        body.push(
          h(
            'div',
            { className: 'hb-sub', key: 'run' },
            `${t('run')}: ${scorecard.runId} · ${scorecard.harness ? scorecard.harness.name : ''}${scorecard.harness && scorecard.harness.model ? ` · ${scorecard.harness.model}` : ''}`,
          ),
        );
      }

      if (charts) body.push(charts);

      const run = runStatus?.run || null;
      const runActive = Boolean(runStatus?.running || (run && ['preflight', 'provisioning', 'running', 'collecting', 'cancelling'].includes(run.state)));
      const runStateLabel = (value) => {
        if (!value) return '—';
        if (value === 'completed') return t('runDone');
        if (value === 'scored') return t('runScored');
        if (value === 'blocked') return t('runBlocked');
        if (value === 'failed' || value === 'interrupted') return t('runFailed');
        if (value === 'cancelled') return t('runCancel');
        if (value === 'running' || value === 'provisioning' || value === 'collecting' || value === 'preflight' || value === 'cancelling') return t('runRunning');
        if (value === 'skipped') return t('runSkipped');
        return t('runPending');
      };
      const runStateClass = (value) => {
        if (['scored', 'completed'].includes(value)) return 'hb-badge-ok';
        if (['blocked', 'failed', 'interrupted'].includes(value)) return 'hb-badge-bad';
        return 'hb-badge-warn';
      };
      const blockerList = [];
      if (preflight) {
        for (const check of preflight.shared || []) if (check.status === 'blocked') blockerList.push(`${check.label}: ${check.detail}`);
        for (const [id, value] of Object.entries(preflight.benchmarks || {})) {
          const name = (runStatus?.adapters || []).find((item) => item.id === id)?.name || id;
          for (const check of value.checks || []) if (check.status === 'blocked') blockerList.push(`${name} · ${check.label}: ${check.detail}`);
        }
      }
      const uniqueBlockers = [...new Set(blockerList)];
      const runPanel = h(
        'section',
        { className: 'hb-run', key: 'run-all' },
        h(
          'div',
          { className: 'hb-run-head' },
          h('span', { className: 'hb-run-title' }, t('runTitle')),
          h(
            'div',
            { className: 'hb-run-actions' },
            runActive
              ? h('button', { type: 'button', className: 'hb-btn hb-btn-ghost', onClick: cancelRun, disabled: runBusy }, t('runCancel'))
              : h(
                  'button',
                  { type: 'button', className: 'hb-btn', onClick: () => startRun('full'), disabled: runBusy || !apiToken, title: apiToken ? t('runAll') : t('runUnavailable') },
                  run ? t('runAgain') : t('runAll'),
                ),
            runActive
              ? null
              : h('button', { type: 'button', className: 'hb-btn hb-btn-ghost', onClick: () => startRun('smoke'), disabled: runBusy || !apiToken }, t('runSmoke')),
            h('button', { type: 'button', className: 'hb-btn hb-btn-ghost', onClick: () => loadPreflight(true), disabled: runBusy }, t('runRefresh')),
          ),
        ),
        run
          ? h(
              'div',
              { className: 'hb-meta' },
              h('span', null, `${t('runRunning')}: `, h('b', null, runStateLabel(run.state))),
              h('span', null, `${t('runScope')}: `, h('b', null, run.scope)),
              h('span', null, `${t('runModel')}: `, h('b', null, run.model || '—')),
            )
          : null,
        preflight
          ? h(
              'div',
              { className: 'hb-meta' },
              h('span', null, `${t('runChecks')}: `, h('b', { className: uniqueBlockers.length ? 'hb-badge-bad' : 'hb-badge-ok' }, uniqueBlockers.length ? String(uniqueBlockers.length) : '0')),
              h('span', null, `Disk: `, h('b', null, preflight.freeGb == null ? '—' : `${preflight.freeGb} GB`)),
              h('span', null, `Checked: `, h('b', null, preflight.checkedAt ? new Date(preflight.checkedAt).toLocaleTimeString() : '—')),
            )
          : null,
        run
          ? h(
              'div',
              { className: 'hb-run-list' },
              ...(run.benchmarks || []).map((item) =>
                h(
                  'div',
                  { className: 'hb-run-row', key: item.id },
                  h('span', { className: 'hb-run-name', title: item.id }, item.name),
                  h('span', { className: `hb-run-status ${runStateClass(item.status)}` }, runStateLabel(item.status)),
                  item.reason ? h('span', { className: 'hb-run-reason', title: item.reason }, item.reason) : null,
                ),
              ),
            )
          : h(
              'div',
              { className: 'hb-run-list' },
              ...(runStatus?.adapters || []).map((item) =>
                h(
                  'div',
                  { className: 'hb-run-row', key: item.id },
                  h('span', { className: 'hb-run-name', title: item.reason }, item.name),
                  h('span', { className: `hb-run-status ${item.support === 'ready' ? 'hb-badge-ok' : 'hb-badge-warn'}` }, item.support === 'ready' ? t('runReady') : t('runPreview')),
                ),
              ),
            ),
        uniqueBlockers.length > 0
          ? h('ul', { className: 'hb-run-checks' }, uniqueBlockers.slice(0, 6).map((line, index) => h('li', { key: `${index}-${line}` }, line)))
          : preflight
            ? h('p', { className: 'hb-run-note' }, t('runNoBlockers'))
            : null,
        runError ? h('p', { className: 'hb-err' }, runError) : null,
        h('p', { className: 'hb-run-note' }, t('runHint')),
        h('p', { className: 'hb-run-note' }, t('runPartialNote')),
        apiToken ? null : h('p', { className: 'hb-err' }, t('runUnavailable')),
      );

      body.push(runPanel);

      if (benchmarkCatalog.length > 0) {
        const rows = benchmarkCatalog.flatMap((column) => column.measures.map((definition) => {
          const relatedCards = benchmarkCards.filter((candidate) => candidate.benchmarkId === definition.benchmarkId);
          const card = relatedCards.find((candidate) => candidate.metrics?.some((metric) => metric.id === definition.id)) || relatedCards[0];
          const metric = card?.metrics?.find((candidate) => candidate.id === definition.id);
          const source = metric?.source || definition.source;
          return h('tr', { key: `${definition.benchmarkId}-${definition.id}` },
            h('td', { title: metric?.evidence || '' }, `${column.label} · ${definition.label}`),
            h('td', { className: 'hb-num' }, !card ? t('benchmarkNotRun') : !metric ? t('benchmarkNotReported') : metric.status === 'scored' ? String(metric.value) : metric.status === 'failed' ? t('benchmarkFailed') : t('benchmarkUnscored')),
            h('td', null, metric?.unit || definition.unit || '—'),
            h('td', { title: source || '' }, `${definition.nativeMetric} · ${definition.benchmark}${card?.track ? ` / ${card.track}` : ''} · ${card?.version || definition.version}`),
          );
        }));
        body.push(h('div', { className: 'hb-section', key: 'benchmark-title' }, t('benchmarkCriteria')));
        body.push(...benchmarkCards.map((card) => {
          const coverage = card.coverage || {};
          const scope = card.scope || {};
          const scopeText = scope.fullBenchmark ? 'full benchmark' : `scoped: ${scope.name || 'subset'}`;
          return h('p', { className: 'hb-note', key: `coverage-${card.runId}` }, `${card.benchmark}${card.track ? ` / ${card.track}` : ''} · ${t('benchmarkCoverage')}: ${coverage.scoredTasks ?? 0}/${coverage.expectedTasks ?? 0} scored · ${coverage.unscoredTasks ?? 0} unscored · ${scopeText}${coverage.complete ? '' : ` · ${t('benchmarkIncomplete')}`}`);
        }));
        body.push(h('div', { className: 'hb-table-wrap', key: 'benchmark-table-wrap' },
          h('table', { className: 'hb-table' },
            h('thead', null, h('tr', null,
              h('th', null, t('benchmarkCriterion')),
              h('th', { className: 'hb-num' }, t('benchmarkValue')),
              h('th', null, t('benchmarkUnit')),
              h('th', null, t('benchmarkBasis')),
            )),
            h('tbody', null, ...rows),
          ),
        ));
      }

      const header = h(
        'header',
        { className: 'hb-head', key: 'head' },
        h(
          'div',
          { className: 'hb-head-text' },
          live ? h('span', { className: 'hb-title' }, h('span', { className: 'hb-dot', style: { background: statusColor(live.status), marginRight: 6 }, 'aria-hidden': true }), t('title')) : h('span', { className: 'hb-title' }, t('title')),
          h(
            'span',
            { className: 'hb-sub' },
            scorecard
              ? `${scorecard.harness ? scorecard.harness.name : ''}${scorecard.harness && scorecard.harness.version ? ` · ${scorecard.harness.version}` : ''}`
              : t('open'),
          ),
        ),
        h(
          'div',
          { className: 'hb-actions' },
          h(
            'div',
            { className: 'hb-segbar', role: 'group', 'aria-label': t('language') },
            ...['vi', 'en'].map((code) => h(
              'button',
              {
                key: code,
                type: 'button',
                className: `hb-seg-btn${language === code ? ' is-on' : ''}`,
                'aria-pressed': language === code,
                onClick: () => {
                  setLanguage(code);
                  try {
                    window.localStorage.setItem('harness-bench-language', code);
                  } catch {
                    /* keep the selection for this panel session */
                  }
                },
              },
              code.toUpperCase(),
            )),
          ),
          h('button', { type: 'button', className: 'hb-icon', onClick: load, 'aria-label': t('refresh') }, t('refresh')),
          inTab ? null : h('button', { type: 'button', className: 'hb-icon', onClick: toggle, 'aria-label': t('close') }, '✕'),
        ),
      );

      if (inTab) {
        return h('div', { className: 'hb-root hb-tab' }, h('style', null, STYLES), header, ...body);
      }

      return h(
        'div',
        { className: 'hb-root' },
        h('style', null, STYLES),
        h(
          'button',
          {
            type: 'button',
            className: 'hb-pill',
            onClick: toggle,
            'aria-expanded': sidebar ? undefined : open,
            title: t('title'),
          },
          h(
            'svg',
            { className: 'hb-glyph', viewBox: '0 0 16 16', 'aria-hidden': true },
            h('rect', { x: 1, y: 9, width: 3, height: 6, rx: 1, fill: 'var(--dsw-alias-brand-primary)' }),
            h('rect', { x: 6, y: 5, width: 3, height: 10, rx: 1, fill: 'var(--dsw-alias-brand-primary)' }),
            h('rect', { x: 11, y: 1, width: 3, height: 14, rx: 1, fill: 'var(--dsw-alias-brand-primary)' }),
          ),
          h('span', null, t('open')),
          live ? h('span', { className: 'hb-dot', style: { background: statusColor(live.status) }, title: t('liveTitle') }) : null,
          headline ? h('span', { className: 'hb-badge' }, headline) : null,
        ),
        open && !sidebar
          ? (() => {
              const popup = h('section', { className: 'hb-root hb-panel hb-popup', role: 'dialog', 'aria-label': t('title') }, h('style', null, STYLES), header, ...body);
              return createPortal && typeof document !== 'undefined' ? createPortal(popup, document.body) : popup;
            })()
          : null,
      );
    }

    const TAB_ID = '@local/harness-bench/charts';
    const TAB_KIND = 'harness-bench';

    return {
      inject: ['slots'],
      apply(ctx) {
        const t = makeTranslator(ctx);
        // Optional right-sidebar tab (ui-chat's pattern): without the sidebar
        // the composer panel draws the charts inline instead.
        const opener = { current: null, available: () => opener.current !== null, toggle: () => opener.current && opener.current() };
        if (typeof ctx.inject === 'function') {
          ctx.inject(['sidebarRightTabs', 'sidebarRight'], (scope) => {
            scope.effect(() =>
              scope.sidebarRightTabs.register({
                id: TAB_ID,
                kind: TAB_KIND,
                priority: 'extension',
                title: () => t('title'),
                guide: [{ id: 'charts', order: 40, title: () => t('title'), description: () => t('chartsGuide') }],
              }),
            );
            scope.slots.inject('sidebar.right.pane.tab', () =>
              scope.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID }, (tabProps) => h(Panel, Object.assign({}, tabProps, { key: tabProps.sessionId, t, mode: 'tab' }))),
            );
            // Pill click: collapse when the panel is showing, else open (or focus) the tab.
            opener.current = () => {
              const right = scope.sidebarRight;
              const expanded = typeof right.isExpanded === 'function' && right.isExpanded();
              const tabs = right.openTabs && typeof right.openTabs.getSnapshot === 'function' ? right.openTabs.getSnapshot() : [];
              const ours = Array.isArray(tabs) && tabs.some((tab) => tab && tab.kind === TAB_KIND);
              if (expanded && ours && typeof right.toggleExpanded === 'function') right.toggleExpanded();
              else right.openTab(TAB_KIND);
            };
            scope.effect(() => () => {
              opener.current = null;
            });
          });
        }
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'harness-bench', order: 30, label: t('open') },
            (slotProps) => h(Panel, Object.assign({}, slotProps, { t, openCharts: opener })),
          ),
        );
      },
    };
  },
});
