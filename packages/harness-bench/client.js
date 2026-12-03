/**
 * Web half of the Harness Bench bundle: a compact score pill in the composer
 * dock that expands into the latest scorecard.
 *
 * The panel is read-only for session scorecards (scans are started by agent
 * tools) and exposes official benchmark run controls when an API token is
 * injected by the Host.
 */
window.__ModuleLoader__.load({
  id: '@local/harness-bench',
  factory(require) {
    const React = require('react');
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
        costSource: 'Source',
        costUnavailable: 'No price for this provider/model',
        costEstimated: 'List-price estimate',
        usageTab: 'Usage',
        outcomeTab: 'Results',
        historyTab: 'History',
        currentRun: 'Current run',
        currentStep: 'Current step',
        latency: 'Latency',
        failures: 'Errors',
        provenanceMeter: 'dsh-cost-meter',
        provenanceOverride: 'Configured price',
        provenanceUnavailable: 'No matching price',
        calls: 'Calls',
        tools: 'Tool calls',
        skills: 'Skills',
        plugins: 'Plugins',
        pluginCalls: 'Plugin calls',
        subagents: 'Subagents',
        errors: 'Errors',
        topTools: 'Top tools',
        flags: 'Flags',
        report: 'Report',
        run: 'Run',
        sessionLabel: 'Session',
        copy: 'Copy',
        copied: 'Copied',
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
        liveBadge: 'Live chat',
        liveSource: 'Scorecard of this session at its last turn end',
        savedSource: 'Latest saved run',
        partial: 'partial capture',
        liveWaiting: 'Live figures update as the session runs; cost and turn summary appear after the first turn ends.',
        estimatedCost: 'Estimated cost',
        cacheHit: 'Cache hit',
        cached: 'cached',
        context: 'Context',
        turnsSteps: 'Turns / steps',
        turnsUnit: 'turns',
        stepsUnit: 'steps',
        callsUnit: 'tool calls',
        pending: 'running',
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
        sessionHealth: 'Session errors',
        noErrors: 'No errors',
        turnErrShort: 'turn',
        toolErrShort: 'tool',
        streakShort: 'streak',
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
        peakContext: 'Peak',
        capability: 'Harness capability',
        capabilityHint: 'What this harness log records (tokens, calls, logging…). Same for every session of one harness: it compares harnesses, not sessions.',
        capabilityNote: 'A property of the harness, not of this session.',
        declared: 'declared, not scored',
        gaps: 'Not recorded',
        sourceSession: 'This session',
        sourceBenchmark: 'Benchmark',
        sourceSaved: 'Saved run',
        sourceCore: 'Core',
        benchmarkCoreHelp: 'Only uses session data and imported results. No external runner is launched.',
        tasksTitle: 'Task evaluator results',
        tasksHelp: 'Task pass/test/rubric scores appear only when imported from a real evaluator.',
        savedProject: 'Project audit: how well the repo is harnessed (rules, skills, hooks…), not this session',
        savedSession: 'Saved session run',
        openCharts: 'Charts',
        chartsTitle: 'Harness Bench charts',
        chartsGuide: 'Tokens, context, tool calls and alerts per step',
        chartTokens: 'Tokens per step',
        chartContext: 'Context used per step',
        chartCategories: 'Tool calls by type',
        chartAlerts: 'Alerts along the run',
        chartsEmpty: 'Charts appear after the first model step with token usage.',
        hoverHint: 'Hover a step to inspect',
        step: 'Step',
        turn: 'turn',
        cacheWrite: 'Cache write',
        window: 'window',
        noWindow: 'window unknown (relative to peak)',
        contextUsed: 'Context used',
        thresholds: 'Alert thresholds 80% / 95%',
        compaction: 'Compaction',
        failed: 'failed',
        warning: 'warning',
        errorLabel: 'error',
        droppedPoints: 'Older steps not charted',
        other: 'Other',
        bench: 'Bench',
        benchmarkCriteria: 'Benchmark task outcomes (agent + harness)',
        benchmarkEmpty: 'No benchmark results yet. Run an evaluator to see measured metrics here.',
        benchmarkCoverage: 'Coverage',
        benchmarkIncomplete: 'Partial coverage — not a full benchmark result.',
        benchmarkUsage: 'Usage',
        benchmarkUsageUnavailable: 'Usage was not captured for this run.',
        benchmarkUsageCoverage: 'Trials with usage',
        benchmarkTokens: 'tokens',
        benchmarkCacheRead: 'Cache read',
        benchmarkCacheWrite: 'Cache write',
        benchmarkCost: 'Cost',
        benchmarkCostUnavailable: 'cost unavailable (missing usage or exact model price)',
        benchmarkCostProvider: 'provider-reported',
        benchmarkCostEstimate: 'estimated',
        benchmarkCriterion: 'Criterion',
        benchmarkValue: 'Result',
        benchmarkUnit: 'Unit',
        benchmarkBasis: 'Measure / source',
        benchmarkUnscored: 'Not scored',
        benchmarkFailed: 'Failed',
        benchmarkNotRun: 'Not run',
        benchmarkNotReported: 'Not reported',
        runTitle: 'Official benchmark runs',
        runHint: 'Check readiness, then run the evaluator to record its metrics.',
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
        activeModel: 'Detected DSH model',
        usageTab: 'Usage',
        outcomeTab: 'Results',
        historyTab: 'History',
        currentRun: 'Current run',
        currentStep: 'Current step',
        latency: 'Tool latency',
        failures: 'Failures',
        provenanceMeter: 'dsh-cost-meter',
        provenanceOverride: 'Configured price',
        provenanceUnavailable: 'Unpriced',
        runChecks: 'Preflight blockers',
        runNoBlockers: 'No blocking preflight check.',
        runReason: 'Reason',
        runRefresh: 'Re-check',
        runStale: 'Environment changed? Re-check before the next run.',
        runPartialNote: 'Unscored metrics are never counted as zero.',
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
        cost: 'Chi phí',
        costUnavailable: 'Chưa có giá cho provider/model này',
        costSource: 'Nguồn',
        costEstimated: 'Ước tính theo giá niêm yết',
        usageTab: 'Sử dụng',
        outcomeTab: 'Kết quả benchmark',
        historyTab: 'Lịch sử',
        currentRun: 'Run hiện tại',
        currentStep: 'Bước hiện tại',
        turnsUnit: 'lượt',
        latency: 'Độ trễ',
        failures: 'Lỗi',
        provenanceMeter: 'dsh-cost-meter',
        provenanceOverride: 'Giá cấu hình',
        provenanceUnavailable: 'Không có giá khớp',
        calls: 'Lượt gọi',
        tools: 'Tool đã gọi',
        skills: 'Skill',
        plugins: 'Plugin',
        pluginCalls: 'Lượt gọi plugin',
        subagents: 'Subagent',
        errors: 'Lỗi',
        topTools: 'Tool dùng nhiều',
        flags: 'Cảnh báo',
        report: 'Báo cáo',
        run: 'Lần chạy',
        sessionLabel: 'Phiên',
        copy: 'Chép',
        copied: 'Đã chép',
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
        liveBadge: 'Phiên trực tiếp',
        liveSource: 'Bảng điểm của phiên này tại lượt kết thúc gần nhất',
        savedSource: 'Lần chạy đã lưu gần nhất',
        partial: 'ghi nhận một phần',
        liveWaiting: 'Số liệu trực tiếp cập nhật khi phiên đang chạy; chi phí và tổng hợp lượt hiện sau lượt đầu tiên.',
        estimatedCost: 'Chi phí ước tính',
        costUnavailable: 'Chưa có giá cho provider/model này',
        costEstimated: 'Ước tính theo giá niêm yết',
        cacheHit: 'Cache hit',
        cached: 'từ cache',
        context: 'Context',
        turnsSteps: 'Lượt / bước',
        turnsUnit: 'lượt',
        stepsUnit: 'bước',
        callsUnit: 'gọi tool',
        pending: 'đang chạy',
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
        sessionHealth: 'Lỗi phiên',
        noErrors: 'Không lỗi',
        turnErrShort: 'lượt',
        toolErrShort: 'tool',
        streakShort: 'chuỗi',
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
        peakContext: 'Đỉnh',
        capability: 'Năng lực harness',
        capabilityHint: 'Log của harness ghi lại được gì (token, call, logging…). Giống nhau với mọi phiên của một harness: để so harness, không để chấm phiên.',
        capabilityNote: 'Đặc tính của harness, không phải của phiên này.',
        declared: 'khai báo, không tính điểm',
        gaps: 'Log chưa ghi',
        sourceSession: 'Phiên này',
        sourceBenchmark: 'Benchmark',
        sourceSaved: 'Run đã lưu',
        sourceCore: 'Core',
        benchmarkCoreHelp: 'Chỉ dùng dữ liệu phiên và kết quả đã nhập. Không chạy evaluator bên ngoài.',
        tasksTitle: 'Kết quả evaluator task',
        tasksHelp: 'Điểm pass/test/rubric chỉ hiện khi nhập kết quả evaluator thật.',
        savedProject: 'Audit project: repo được dựng harness tốt đến đâu (rules, skills, hooks…), không phải phiên này',
        savedSession: 'Run phiên đã lưu',
        openCharts: 'Biểu đồ',
        chartsTitle: 'Biểu đồ Harness Bench',
        chartsGuide: 'Token, context, lượt gọi tool và cảnh báo theo từng bước',
        chartTokens: 'Token mỗi bước',
        chartContext: 'Context đã dùng mỗi bước',
        chartCategories: 'Lượt gọi tool theo loại',
        chartAlerts: 'Cảnh báo trong lần chạy',
        chartsEmpty: 'Biểu đồ hiện sau bước model đầu tiên có số liệu token.',
        hoverHint: 'Rê chuột lên bước để xem',
        step: 'Bước',
        turn: 'lượt',
        cacheWrite: 'Ghi cache',
        window: 'cửa sổ',
        noWindow: 'không rõ cửa sổ (so với đỉnh)',
        contextUsed: 'Context đã dùng',
        thresholds: 'Ngưỡng cảnh báo 80% / 95%',
        compaction: 'Nén context',
        failed: 'lỗi',
        warning: 'cảnh báo',
        errorLabel: 'lỗi',
        droppedPoints: 'Số bước cũ không vẽ',
        other: 'Khác',
        bench: 'Bench',
        benchmarkCriteria: 'Kết quả task benchmark (agent + harness)',
        benchmarkEmpty: 'Ch\u01b0a c\u00f3 k\u1ebft qu\u1ea3 benchmark. Ch\u1ea1y evaluator \u0111\u1ec3 xem c\u00e1c ch\u1ec9 s\u1ed1 \u0111\u00e3 \u0111o.',
        benchmarkCoverage: 'Độ phủ',
        benchmarkIncomplete: 'Độ phủ chưa đủ — đây không phải kết quả benchmark đầy đủ.',
        benchmarkUsage: 'Mức dùng',
        benchmarkUsageUnavailable: 'Lượt chạy này không ghi nhận được usage.',
        benchmarkUsageCoverage: 'Lượt có usage',
        benchmarkTokens: 'token',
        benchmarkCacheRead: 'Cache đọc',
        benchmarkCacheWrite: 'Cache ghi',
        benchmarkCost: 'Chi phí',
        benchmarkCostUnavailable: 'chưa có chi phí (thiếu usage hoặc giá model chính xác)',
        benchmarkCostProvider: 'do provider báo',
        benchmarkCostEstimate: 'ước tính',
        benchmarkCriterion: 'Tiêu chí',
        benchmarkValue: 'Kết quả',
        benchmarkUnit: 'Đơn vị',
        benchmarkBasis: 'Chỉ số / nguồn',
        benchmarkUnscored: 'Chưa chấm',
        benchmarkFailed: 'Lỗi khi chấm',
        benchmarkNotRun: 'Chưa chạy',
        benchmarkNotReported: 'Không có trong kết quả',
        runTitle: 'Chạy benchmark chính thức',
        runHint: 'Ki\u1ec3m tra \u0111i\u1ec1u ki\u1ec7n r\u1ed3i ch\u1ea1y evaluator \u0111\u1ec3 ghi nh\u1eadn ch\u1ec9 s\u1ed1.',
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
        activeModel: 'Model DSH đã nhận diện',
        usageTab: 'Sử dụng',
        outcomeTab: 'Kết quả benchmark',
        historyTab: 'Run đã lưu',
        currentRun: 'Run hiện tại',
        currentStep: 'Bước hiện tại',
        latency: 'Độ trễ tool',
        failures: 'Lỗi',
        provenanceMeter: 'dsh-cost-meter',
        provenanceOverride: 'Giá cấu hình',
        provenanceUnavailable: 'Chưa có giá',
        runChecks: 'Điểm chặn trước khi chạy',
        runNoBlockers: 'Không có kiểm tra nào chặn.',
        runReason: 'Lý do',
        runRefresh: 'Kiểm tra lại',
        runStale: 'Môi trường đã đổi? Kiểm tra lại trước lần chạy sau.',
        runPartialNote: 'Metric ch\u01b0a ch\u1ea5m kh\u00f4ng t\u00ednh l\u00e0 0.',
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
.hb-panel{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:10px;max-height:62vh;overflow:auto}
.hb-segbar{display:inline-flex;align-self:flex-start;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:2px;gap:2px}
.hb-segbar-tabs{display:grid;grid-template-columns:repeat(3,1fr);align-self:stretch}
.hb-seg-btn{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;padding:4px 10px;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap}
.hb-seg-btn.is-on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}
.hb-seg-btn:disabled{opacity:.45;cursor:default}
.hb-tab-pill{font-size:10px;font-variant-numeric:tabular-nums;padding:0 5px;border-radius:999px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1)}
.hb-panel>*,.hb-tab>*{flex-shrink:0}
.hb-chip-warn{color:var(--dsw-alias-state-warn-primary)}
.hb-head{display:flex;align-items:flex-start;gap:8px;justify-content:space-between}
.hb-head-text{display:flex;flex-direction:column;gap:2px;min-width:0}
.hb-title{font-weight:600;color:var(--dsw-alias-label-primary);display:inline-flex;align-items:center;gap:6px}
.hb-sub{color:var(--dsw-alias-label-secondary);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hb-actions{display:flex;gap:4px;flex:none;align-items:center}
.hb-icon{border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:6px;padding:2px 6px;font:inherit;font-size:12px;cursor:pointer}
.hb-icon:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.hb-hero{display:flex;align-items:baseline;gap:10px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-base)}
.hb-score{font-size:28px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);line-height:1}
.hb-grade{font-size:12px;color:var(--dsw-alias-label-secondary)}
.hb-section{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.hb-section b{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.hb-kpi-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.hb-core-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.hb-core-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.hb-core-card{display:flex;flex-direction:column;gap:3px;min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:8px;background:var(--dsw-alias-bg-base)}
.hb-core-card strong{font-size:15px;line-height:1.2;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis}
.hb-core-cost-card{grid-column:1/-1}
.hb-core-cost{font-size:22px;font-weight:700}
.hb-core-note{font-size:10px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.hb-core-tab{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);border-radius:8px;padding:7px 9px;font:inherit;font-size:12px;cursor:pointer}
.hb-core-tab[aria-selected="true"]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
.hb-core-cost{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.hb-core-note{font-size:11px;color:var(--dsw-alias-label-secondary)}
.hb-core-result{display:flex;flex-direction:column;gap:5px;padding:8px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.hb-core-metric{display:flex;justify-content:space-between;gap:12px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.hb-core-metric b{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;text-align:right}
.hb-kpi{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:3px;background:var(--dsw-alias-bg-base);min-width:0}
.hb-kpi.is-primary{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 35%,var(--dsw-alias-border-l1))}
.hb-kpi.is-bad{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-border-l1))}
.hb-kpi.is-warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-border-l1))}
.hb-kpi-head{display:flex;justify-content:space-between;align-items:baseline;gap:6px}
.hb-kpi-label{font-size:11px;color:var(--dsw-alias-label-secondary)}
.hb-kpi-value{font-size:17px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hb-kpi.is-primary .hb-kpi-value{font-size:19px}
.hb-kpi.is-bad .hb-kpi-value{color:var(--dsw-alias-state-error-primary)}
.hb-kpi.is-warn .hb-kpi-value{color:var(--dsw-alias-state-warn-primary)}
.hb-kpi.is-ok .hb-kpi-value{color:var(--dsw-alias-state-success-primary)}
.hb-kpi-sub{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hb-meter{position:relative;height:6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden;margin-top:2px}
.hb-meter-fill{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary);max-width:100%}
.hb-kpi.is-warn .hb-meter-fill{background:var(--dsw-alias-state-warn-primary)}
.hb-kpi.is-bad .hb-meter-fill{background:var(--dsw-alias-state-error-primary)}
.hb-meter-mark{position:absolute;top:0;bottom:0;width:1px;background:var(--dsw-alias-label-secondary);opacity:.45;pointer-events:none}
.hb-strip{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 8px;background:var(--dsw-alias-bg-base)}
.hb-strip.is-five{grid-template-columns:repeat(5,minmax(0,1fr))}
.hb-strip-item{display:flex;flex-direction:column;gap:1px;min-width:0}
.hb-strip-label{font-size:10px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hb-strip-value{font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hb-activity{display:flex;flex-direction:column;gap:6px}
.hb-stack-group{display:flex;flex-direction:column;gap:10px}
.hb-activity-meta{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}
.hb-activity-meta b{color:var(--dsw-alias-label-primary);font-weight:600}
.hb-cap{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:7px 9px;background:var(--dsw-alias-bg-base)}
.hb-cap>summary{cursor:pointer;list-style:none;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;gap:6px}
.hb-cap>summary::-webkit-details-marker{display:none}
.hb-cap>summary::before{content:'▸';flex:none;line-height:1}
.hb-cap[open]>summary::before{content:'▾'}
.hb-cap-head{display:flex;flex:1;min-width:0;justify-content:space-between;align-items:baseline;gap:8px}
.hb-cap>summary b{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.hb-cap-body{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.hb-gaps{margin:0;padding-left:16px;color:var(--dsw-alias-label-secondary);font-size:12px;display:flex;flex-direction:column;gap:2px}
.hb-dims{display:flex;flex-direction:column;gap:6px}
.hb-dim{display:grid;grid-template-columns:120px 1fr 44px;align-items:center;gap:8px}
.hb-dim-label{color:var(--dsw-alias-label-secondary);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hb-track{display:block;height:6px;border-radius:3px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.hb-fill{display:block;height:6px;border-radius:3px;max-width:100%}
.hb-dim-score{text-align:right;font-variant-numeric:tabular-nums;font-weight:600;color:var(--dsw-alias-label-primary)}
.hb-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.hb-cell{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 8px;display:flex;flex-direction:column;gap:2px;background:var(--dsw-alias-bg-base)}
.hb-cell-label{font-size:11px;color:var(--dsw-alias-label-secondary)}
.hb-cell-value{font-variant-numeric:tabular-nums;font-weight:600;color:var(--dsw-alias-label-primary)}
.hb-row{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
.hb-chip{border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:2px 8px;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.hb-note{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}
.hb-flags{display:flex;flex-direction:column;gap:4px;margin:0;padding:0;list-style:none}
.hb-flag{color:var(--dsw-alias-state-warn-primary);font-size:12px}
.hb-link{color:var(--dsw-alias-brand-primary);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hb-loading{color:var(--dsw-alias-label-secondary);font-size:12px}
.hb-err{color:var(--dsw-alias-state-error-primary);font-size:12px}
.hb-dot{width:8px;height:8px;border-radius:50%;flex:none;display:inline-block}
.hb-tab{padding:12px 14px;gap:10px;height:100%;overflow:auto;box-sizing:border-box}
.hb-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:6px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11px;color:var(--dsw-alias-label-secondary)}
.hb-foot-id{display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden}
.hb-foot-id span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.hb-copy-btn{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:5px;padding:1px 6px;font:inherit;font-size:10px;cursor:pointer;flex:none}
.hb-copy-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.hb-foot-tag{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary);border-bottom:1px dotted var(--dsw-alias-border-l1);cursor:help}
.hb-viz{--hb-s1:#257de0;--hb-s2:#f47230;--hb-s3:#00b894;--hb-s4:#f2a600;--hb-s5:#ee7fac;--hb-grid:#e7e7e7;--hb-axis:#c2c2c2;--hb-warn:#fbb315;--hb-crit:#dc3c3d;display:flex;flex-direction:column;gap:12px;padding-top:4px;border-top:1px solid var(--dsw-alias-border-l1)}
body[data-ds-dark-theme] .hb-viz{--hb-s1:#338ced;--hb-s2:#e76624;--hb-s3:#00a888;--hb-s4:#d28e05;--hb-s5:#e24d8b;--hb-grid:#303030;--hb-axis:#474747}
.hb-fig{margin:0;display:flex;flex-direction:column;gap:6px}
.hb-fig-title{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.hb-fig-max{font-weight:400;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
.hb-readout-slot{position:sticky;top:0;height:0;overflow:visible;z-index:2;pointer-events:none;display:flex;justify-content:flex-end}
.hb-readout{font-size:11px;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:2px 8px;box-shadow:0 2px 10px rgba(0,0,0,.14);max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hb-muted{color:var(--dsw-alias-label-secondary)}
.hb-cols{display:flex;align-items:flex-end;gap:2px;height:92px;border-bottom:1px solid var(--hb-axis)}
.hb-col{flex:1 1 0;max-width:24px;height:100%;display:flex;align-items:flex-end;cursor:default;outline:none;border-radius:4px 4px 0 0}
.hb-col.is-hover,.hb-col:focus-visible{background:var(--hb-grid)}
.hb-stack{width:100%;display:flex;flex-direction:column-reverse;gap:1px;border-radius:4px 4px 0 0;overflow:hidden;min-height:1px}
.hb-seg{display:block;flex-basis:0;min-height:1px}
.hb-legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.hb-key{display:inline-flex;align-items:center;gap:5px}
.hb-key i{width:10px;height:10px;border-radius:3px;display:inline-block}
.hb-key i.is-dash{height:0;border-top:2px dashed var(--hb-warn);border-radius:0}
.hb-key i.is-compaction{width:2px;height:10px;background:var(--dsw-alias-label-secondary);border-radius:0}
.hb-area{position:relative;height:92px;border-bottom:1px solid var(--hb-axis)}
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
.hb-table-wrap{overflow-x:auto}
.hb-table{width:100%;border-collapse:collapse;font-size:12px;color:var(--dsw-alias-label-primary)}
.hb-table th{text-align:left;font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);padding:4px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.hb-table td{padding:3px 0;border-bottom:1px solid var(--hb-grid)}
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
.hb-run-list{display:flex;flex-direction:column;gap:4px}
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

    function compactNumber(value) {
      if (!Number.isFinite(value)) return '—';
      if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
      if (value >= 1e4) return `${Math.round(value / 1e3)}k`;
      if (value >= 1e3) return `${(value / 1e3).toFixed(1)}k`;
      return String(Math.round(value));
    }

    function formatPercent(value, decimals = 1) {
      if (!Number.isFinite(value)) return '—';
      const scaled = value * 100;
      if (decimals === 0 || Math.abs(scaled - Math.round(scaled)) < 0.05) return `${Math.round(scaled)}%`;
      return `${scaled.toFixed(decimals)}%`;
    }

    function shortenId(value) {
      const text = String(value || '');
      if (text.length <= 22) return text;
      return `${text.slice(0, 18)}…${text.slice(-4)}`;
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

    const CAPABILITY_DIMENSIONS = new Set(['tokens', 'logging', 'calls', 'visualization', 'reproducibility']);
    const CATEGORY_KEYS = ['core', 'skill', 'mcp', 'plugin', 'subagent'];

    function statusColor(status) {
      if (status === 'error') return 'var(--dsw-alias-state-error-primary)';
      if (status === 'warn') return 'var(--dsw-alias-state-warn-primary)';
      return 'var(--dsw-alias-state-success-primary)';
    }

    function localizeFlag(flag, language, t) {
      const dimLabel = t(DIMENSION_LABEL_KEY[flag.dimension] || flag.dimension);
      let message = String(flag.message || '');
      if (language === 'vi') {
        const declaredMatch = /^(\d+)\/(\d+) UI surfaces are declared, not observed$/.exec(message);
        if (declaredMatch) {
          message = `${declaredMatch[1]}/${declaredMatch[2]} bề mặt UI được khai báo, chưa quan sát trực tiếp`;
        } else if (message === 'No UI capability declaration for this harness; the score is inferred from the log') {
          message = 'Chưa khai báo UI cho harness này; điểm được suy ra từ log';
        } else {
          const badLinesMatch = /^(\d+) log lines were unparsable$/.exec(message);
          if (badLinesMatch) message = `${badLinesMatch[1]} dòng log không đọc được`;
          const mandatoryMatch = /^Mandatory check failed: (.+)$/.exec(message);
          if (mandatoryMatch) message = `Trượt kiểm tra bắt buộc: ${mandatoryMatch[1]}`;
        }
      }
      return `${dimLabel}: ${message}`;
    }

    // ---- Shared building blocks ---------------------------------------

    function CopyIdFooter(props) {
      const { id, label, tag, tagHint, t } = props;
      const [copied, setCopied] = useState(false);
      const onCopy = () => {
        if (!id) return;
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(String(id));
          }
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard unavailable */
        }
      };
      if (!id && !tag) return null;
      return h(
        'div',
        { className: 'hb-foot' },
        id
          ? h(
              'div',
              { className: 'hb-foot-id', title: String(id) },
              h('span', null, `${label}: ${shortenId(id)}`),
              h('button', { type: 'button', className: 'hb-copy-btn', onClick: onCopy }, copied ? t('copied') : t('copy')),
            )
          : h('span', null),
        tag ? h('span', { className: 'hb-foot-tag', title: tagHint || undefined }, tag) : null,
      );
    }

    function CapabilityAccordion(props) {
      const { scorecard, language, t } = props;
      if (!scorecard || !scorecard.capability) return null;
      const dimensions = h(
        'div',
        { className: 'hb-dims' },
        Object.entries(scorecard.dimensions || {})
          .filter(([id]) => id !== 'task')
          .map(([id, dimension]) => {
            const score = Number.isFinite(dimension.score) ? dimension.score : 0;
            return h(
              'div',
              { className: 'hb-dim', key: id },
              h('span', { className: 'hb-dim-label', title: dimension.label }, t(DIMENSION_LABEL_KEY[id] || id)),
              h(
                'span',
                { className: 'hb-track', role: 'img', 'aria-label': `${t(DIMENSION_LABEL_KEY[id] || id)} ${score}` },
                h('span', {
                  className: 'hb-fill',
                  style: { width: Number.isFinite(dimension.score) ? `${Math.max(2, score)}%` : '0%', background: scoreColor(score) },
                }),
              ),
              h(
                'span',
                { className: 'hb-dim-score', title: !dimension.weight ? t('declared') : undefined },
                Number.isFinite(dimension.score) ? (!dimension.weight ? '*' : '') + dimension.score : '—',
              ),
            );
          }),
      );
      const gapItems = [];
      for (const [id, dimension] of Object.entries(scorecard.dimensions || {})) {
        if (id === 'task' || !dimension.weight) continue;
        const list = Array.isArray(dimension.gaps)
          ? dimension.gaps
          : (dimension.checks || []).filter((item) => item.status === 'fail' || item.status === 'warn');
        for (const item of list) gapItems.push(h('li', { key: id + item.id, title: item.detail || '' }, item.label));
      }
      const capFlags = (Array.isArray(scorecard.flags) ? scorecard.flags : []).filter((flag) => CAPABILITY_DIMENSIONS.has(flag.dimension));

      return h(
        'details',
        { className: 'hb-cap', title: t('capabilityHint') },
        h(
          'summary',
          null,
          h(
            'span',
            { className: 'hb-cap-head' },
            h('span', null, t('capability')),
            h('b', null, Number.isFinite(scorecard.capability.score) ? `${scorecard.capability.score} / 100` : '—'),
          ),
        ),
        h(
          'div',
          { className: 'hb-cap-body' },
          h('p', { className: 'hb-note' }, `${t('capabilityNote')} * = ${t('declared')}.`),
          dimensions,
          capFlags.length > 0
            ? h(
                'ul',
                { className: 'hb-flags' },
                capFlags.slice(0, 6).map((flag, index) => h('li', { className: 'hb-flag', key: `${flag.dimension}-${index}` }, localizeFlag(flag, language, t))),
              )
            : null,
          gapItems.length > 0 ? h('div', { className: 'hb-section' }, t('gaps')) : null,
          gapItems.length > 0 ? h('ul', { className: 'hb-gaps' }, gapItems) : null,
        ),
      );
    }

    /** Unified session overview (zero duplication): 2x2 highlighted KPIs + compact token/activity strips. */
    function SessionMetrics(props) {
      const { live, scorecard, language, t, costQuote } = props;
      const totals = (scorecard && scorecard.totals) || {};
      const figures = (scorecard && scorecard.figures) || null;
      const liveUsage = (live && live.usage) || null;
      const cardUsage = totals.usage || null;
      const usage = liveUsage && (!cardUsage || (liveUsage.total || 0) >= (cardUsage.total || 0)) ? liveUsage : cardUsage || {};

      const series = (live && Array.isArray(live.series) && live.series) || (scorecard && scorecard.timeline && Array.isArray(scorecard.timeline.series) && scorecard.timeline.series) || [];
      const seriesLastStep = series.length ? series[series.length - 1].n : 0;

      const turns = Math.max(live?.turns || 0, totals.turns || 0, figures ? (figures.turnsCompleted || 0) + (figures.turnsFailed || 0) : 0);
      const steps = Math.max(live?.steps || 0, totals.steps || 0, seriesLastStep);
      const turnsFailed = figures ? figures.turnsFailed || 0 : totals.turnErrors || 0;
      const turnsCompleted = figures ? figures.turnsCompleted || 0 : Math.max(0, turns - turnsFailed);

      const toolCalls = Math.max(live?.calls || 0, totals.toolCalls || 0);
      const toolErrors = Math.max(live?.errors || 0, figures?.toolErrors ?? totals.toolErrors ?? 0);
      const toolErrorRate = toolCalls > 0 ? toolErrors / toolCalls : figures?.toolErrorRate ?? null;
      const errorStreak = figures?.maxErrorStreak || 0;

      const cacheHitRate =
        Number.isFinite(live?.cacheHitRate) && liveUsage && (liveUsage.total || 0) >= (cardUsage?.total || 0)
          ? live.cacheHitRate
          : Number.isFinite(figures?.cacheHitRate)
            ? figures.cacheHitRate
            : Number.isFinite(usage.input) && Number.isFinite(usage.cacheRead) && usage.input + usage.cacheRead > 0
              ? usage.cacheRead / (usage.input + usage.cacheRead)
              : null;

      const contextWindow = live?.contextWindow || totals.contextWindow || null;
      const contextTokens = Number.isFinite(live?.contextTokens) && live.contextTokens > 0 ? live.contextTokens : totals.peakContextTokens || 0;
      const peakContextTokens = Math.max(live?.peakContextTokens || 0, totals.peakContextTokens || 0, contextTokens);
      const contextPressure = contextWindow && contextTokens > 0 ? contextTokens / contextWindow : live?.contextPressure ?? figures?.contextPressure ?? null;
      const peakPressure = contextWindow && peakContextTokens > 0 ? peakContextTokens / contextWindow : figures?.contextPressure ?? null;
      const compactions = live?.compactions || 0;

      const hasError = turnsFailed > 0 || toolErrors > 0 || errorStreak >= 3;
      const healthClass = hasError ? 'is-bad' : turns > 0 || toolCalls > 0 ? 'is-ok' : '';
      const healthParts = [];
      if (turnsFailed > 0) healthParts.push(`${formatNumber(turnsFailed)} ${t('turnErrShort')}`);
      if (toolErrors > 0) healthParts.push(`${formatNumber(toolErrors)} ${t('toolErrShort')}`);
      const healthValue = healthParts.length > 0 ? healthParts.join(' · ') : t('noErrors');
      const healthSubParts = [];
      if (turns > 0) healthSubParts.push(`${formatNumber(turnsCompleted)}/${formatNumber(turns)} ${t('turnsUnit')}`);
      if (toolErrors > 0 && Number.isFinite(toolErrorRate)) healthSubParts.push(`${formatPercent(toolErrorRate)} ${t('toolErrShort')}`);
      if (errorStreak >= 2) healthSubParts.push(`${t('streakShort')} ${formatNumber(errorStreak)}`);
      if (healthSubParts.length === 0 && steps > 0) healthSubParts.push(`${formatNumber(steps)} ${t('stepsUnit')}`);

      const cacheClass = !Number.isFinite(cacheHitRate) ? '' : cacheHitRate >= 0.8 ? 'is-ok' : cacheHitRate < 0.5 ? 'is-warn' : '';
      const ctxClass = !Number.isFinite(contextPressure) ? '' : contextPressure >= 0.95 ? 'is-bad' : contextPressure >= 0.8 ? 'is-warn' : '';
      const meterPct = Number.isFinite(contextPressure) ? Math.min(100, Math.max(0, contextPressure * 100)) : 0;

      const ctxSubParts = [];
      if (contextWindow) ctxSubParts.push(`${compactNumber(contextTokens)} / ${compactNumber(contextWindow)}`);
      else if (contextTokens > 0) ctxSubParts.push(`${compactNumber(contextTokens)} token`);
      if (Number.isFinite(peakPressure)) ctxSubParts.push(`${t('peakContext')} ${formatPercent(peakPressure)}`);
      if (compactions > 0) ctxSubParts.push(`${t('compaction')} ×${compactions}`);

      const cost = Number.isFinite(costQuote?.total) ? costQuote.total : Number.isFinite(totals.costUsd) ? totals.costUsd : null;
      const pluginCount = live?.byCategory?.plugin ?? totals.pluginCalls ?? 0;
      const mcpCount = live?.byCategory?.mcp ?? 0;
      const subagentCount = live?.byCategory?.subagent ?? 0;
      const latencyMs = Number.isFinite(live?.avgToolDurationMs) ? live.avgToolDurationMs : Number.isFinite(scorecard?.dimensions?.calls?.evidence?.avgDurationMs) ? scorecard.dimensions.calls.evidence.avgDurationMs : null;
      const coreMetrics = h('div', { className: 'hb-core-metrics' },
        h('section', { className: 'hb-core-card hb-core-cost-card' },
          h('span', { className: 'hb-kpi-label' }, t('cost')),
          h('strong', { className: 'hb-core-cost' }, cost === null ? '—' : `$${cost.toFixed(4)}`),
          h('span', { className: 'hb-core-note' }, costQuote ? `${costQuote.provider}/${costQuote.model} · ${t('costEstimated')}` : cost === null ? t('costUnavailable') : `${t('costEstimated')} · ${compactNumber(usage.total)} token`),
        ),
        h('section', { className: 'hb-core-card' }, h('span', { className: 'hb-kpi-label' }, t('sessionHealth')), h('strong', null, healthValue), h('span', { className: 'hb-core-note' }, healthSubParts.join(' · ') || '—')),
        h('section', { className: 'hb-core-card' }, h('span', { className: 'hb-kpi-label' }, t('tokens')), h('strong', null, compactNumber(usage.total)), h('span', { className: 'hb-core-note' }, `${t('input')} ${compactNumber(usage.input)} · ${t('output')} ${compactNumber(usage.output)} · ${t('cached')} ${compactNumber(usage.cacheRead)}`)),
        h('section', { className: 'hb-core-card' }, h('span', { className: 'hb-kpi-label' }, t('pluginCalls')), h('strong', null, formatNumber(pluginCount + mcpCount + subagentCount)), h('span', { className: 'hb-core-note' }, `${t('plugins')} ${formatNumber(pluginCount)} · MCP ${formatNumber(mcpCount)} · ${t('subagents')} ${formatNumber(subagentCount)}`)),
        h('section', { className: 'hb-core-card' }, h('span', { className: 'hb-kpi-label' }, t('latency')), h('strong', null, latencyMs === null ? '—' : `${Math.round(latencyMs)} ms`), h('span', { className: 'hb-core-note' }, `${formatNumber(toolCalls)} ${t('callsUnit')}`)),
        h('section', { className: 'hb-core-card' }, h('span', { className: 'hb-kpi-label' }, t('context')), h('strong', null, Number.isFinite(contextPressure) ? formatPercent(contextPressure, 0) : compactNumber(contextTokens)), h('span', { className: 'hb-core-note' }, ctxSubParts.join(' · ') || '—')),
      );

      // Only show non-capability flags in the session view; capability flags live inside CapabilityAccordion.
      const sessionFlags = (Array.isArray(scorecard?.flags) ? scorecard.flags : []).filter((flag) => !CAPABILITY_DIMENSIONS.has(flag.dimension));

      return h(
        'div',
        { className: 'hb-stack-group' },
        coreMetrics,
        sessionFlags.length > 0
          ? h(
              'ul',
              { className: 'hb-flags' },
              sessionFlags.slice(0, 6).map((flag, index) => h('li', { className: 'hb-flag', key: `${flag.dimension}-${index}` }, localizeFlag(flag, language, t))),
            )
          : null,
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

    function pointParts(point) {
      return { cacheRead: point.cacheRead, fresh: point.input, cacheWrite: point.cacheWrite, output: point.output };
    }

    /** Zero-height sticky overlay readout when a step is hovered (avoids idle clutter & layout shift). */
    function HoverReadout(props) {
      const { point, contextWindow, t } = props;
      if (!point) return null;
      const parts = [
        `${t('step')} ${point.n} (${t('turn')} ${point.turn})`,
        `${t('input')} ${compactNumber(point.input)}`,
        `${t('cache')} ${compactNumber(point.cacheRead)}`,
        `${t('output')} ${compactNumber(point.output)}`,
        `${t('context')} ${contextWindow ? formatPercent(point.context / contextWindow, 0) : compactNumber(point.context)}`,
        `${t('tools')} ${point.calls}${point.errors ? ` · ${t('errors')} ${point.errors}` : ''}`,
      ];
      if (point.compaction) parts.push(t('compaction'));
      return h('div', { className: 'hb-readout-slot', 'aria-live': 'polite' }, h('div', { className: 'hb-readout' }, parts.join(' · ')));
    }

    /** 1. Stacked columns: tokens per model step. */
    function TokenChart(props) {
      const { series, hover, setHover, t } = props;
      const max = Math.max(1, ...series.map((point) => point.input + point.cacheRead + point.cacheWrite + point.output));
      const hasCacheWrite = series.some((point) => point.cacheWrite > 0);
      const visibleLegend = hasCacheWrite ? TOKEN_SERIES : TOKEN_SERIES.filter((serie) => serie.key !== 'cacheWrite');
      return h(
        'figure',
        { className: 'hb-fig' },
        h(
          'figcaption',
          { className: 'hb-fig-title' },
          t('chartTokens'),
          h('span', { className: 'hb-fig-max', title: t('hoverHint') }, `max ${compactNumber(max)}`),
        ),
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
          visibleLegend.map((serie) => h('span', { key: serie.key, className: 'hb-key' }, h('i', { style: { background: serie.color } }), t(serie.label))),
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
        h('figcaption', { className: 'hb-fig-title' }, t('chartCategories'), h('span', { className: 'hb-fig-max' }, `${formatNumber(total)} ${t('callsUnit')}`)),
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

    /** 4. Alerts placed on the step axis (only rendered when there are actual runtime alerts). */
    function AlertTimeline(props) {
      const { alerts, steps, t } = props;
      if (!alerts || alerts.length === 0) return null;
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
                h('span', { className: alert.severity === 'error' ? 'hb-fail' : 'hb-warnmark' }, alert.severity === 'error' ? '● ' : '▲ '),
                alert.point ? `${t('step')} ${alert.point} · ` : '',
                alert.message,
              ),
            ),
        ),
      );
    }

    /** Charts over one timeline (live session or saved run). */
    function Charts(props) {
      const { timeline, t } = props;
      const [hover, setHover] = useState(null);
      const series = (timeline && Array.isArray(timeline.series) && timeline.series) || [];
      if (series.length === 0) return h('p', { className: 'hb-note' }, t('chartsEmpty'));
      const index = hover !== null && hover < series.length ? hover : null;
      return h(
        'div',
        { className: 'hb-viz' },
        h(HoverReadout, { point: index !== null ? series[index] : null, contextWindow: timeline.contextWindow, t }),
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
      const t = useCallback((key) => STRINGS[language][key] ?? props.t(key), [language, props.t]);
      const inTab = props.mode === 'tab';
      const [loading, setLoading] = useState(false);
      const [error, setError] = useState(null);
      const [savedCard, setSavedCard] = useState(null);
      const [liveCard, setLiveCard] = useState(null);
      const [costQuote, setCostQuote] = useState(null);
      const [benchmarkCards, setBenchmarkCards] = useState([]);
      const [activeTab, setActiveTab] = useState('usage');
      const base = (typeof window !== 'undefined' && window.__HARNESS_BENCH_API__) || '/harness-bench/api';
      // Only core Usage/Results/History views; official runner state and controls are intentionally absent.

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
        } catch {
          setError(t('error'));
          setSavedCard(null);
        } finally {
          setLoading(false);
        }
      }, [base, t]);

      const loadBenchmark = useCallback(async () => {
        try {
          const response = await fetch(`${base}/benchmark-latest`, { headers: { accept: 'application/json' } });
          if (!response.ok) return;
          const payload = await response.json();
          setBenchmarkCards(payload && payload.empty === false && Array.isArray(payload.scorecards) ? payload.scorecards : []);
        } catch {
          /* Imported evaluator output is optional in core mode. */
        }
      }, [base]);

      const loadLive = useCallback(async () => {
        if (!sessionId) return;
        try {
          const response = await fetch(`${base}/live`, { headers: { accept: 'application/json' } });
          if (!response.ok) return;
          const payload = await response.json();
          const row = (payload.sessions || []).find((entry) => entry.sessionId === sessionId);
          setLiveCard(row && row.scorecard ? Object.assign({}, row.scorecard, { partial: row.partial }) : null);
          setCostQuote(row?.scorecard?.totals?.costQuote ?? null);
        } catch {
          /* live route unavailable: keep saved run, never invent cost */
        }
      }, [base, sessionId]);

      useEffect(() => {
        loadSaved();
        loadLive();
        loadBenchmark();
      }, [loadSaved, loadLive, loadBenchmark]);

      useEffect(() => {
        if (!live || liveTurns < 0) return undefined;
        const timer = setTimeout(loadLive, 150);
        return () => clearTimeout(timer);
      }, [live?.lastAt, liveTurns, loadLive]);

      const toggle = useCallback(() => props.openCharts?.toggle?.(), [props.openCharts]);

      const hasSession = Boolean(live || liveCard);
      const effectiveTab = activeTab;
      const primaryCard = effectiveTab === 'history' ? savedCard : liveCard || savedCard;
      const scoreKind = primaryCard && primaryCard.composite ? primaryCard.composite.kind : null;
      const headline = !primaryCard
        ? ''
        : scoreKind === 'task'
          ? `Q ${primaryCard.composite.score}`
          : scoreKind === 'observed'
            ? ''
            : `${primaryCard.composite.score} (${primaryCard.composite.grade})`;

      const renderHero = (card) => {
        if (!card || !card.composite) return null;
        const composite = card.composite;
        if (composite.kind === 'task') {
          const tags = [composite.success ? t('taskSuccess') : t('taskFailed')];
          if (composite.full) tags.push(t('taskFull'));
          if (Array.isArray(composite.failedGates) && composite.failedGates.length > 0) tags.push(t('gateFailed'));
          return h(
            'div',
            { className: 'hb-hero', key: 'hero' },
            h('span', { className: 'hb-score', style: { color: scoreColor(composite.score) } }, composite.score),
            h('span', { className: 'hb-grade' }, `/ 100 · ${t('taskScore')} · ${tags.join(' · ')}`),
          );
        }
        if (composite.kind === 'observed') return null;
        return h(
          'div',
          { className: 'hb-hero', key: 'hero' },
          h('span', { className: 'hb-score', style: { color: scoreColor(composite.score) } }, composite.score),
          h('span', { className: 'hb-grade' }, `/ 100 · ${composite.grade} · ${t('composite')}`),
        );
      };

      const body = [];

      // Unified 3-tab bar
      body.push(h('div', { className: 'hb-core-tabs', role: 'tablist', 'aria-label': t('title'), key: 'core-tabs' },
        ...[
          ['usage', t('usageTab')],
          ['results', t('outcomeTab')],
          ['history', t('historyTab')],
        ].map(([id, label]) => h('button', {
          type: 'button', key: id, role: 'tab', className: 'hb-core-tab',
          'aria-selected': effectiveTab === id,
          onClick: () => setActiveTab(id),
        }, label)),
      ));

      // ---- TAB 1: CORE USAGE ----
      if (effectiveTab === 'usage') {
        if (loading && !live && !liveCard) {
          body.push(h('p', { className: 'hb-loading', key: 'loading' }, t('loading')));
        } else if (error && !live && !liveCard) {
          body.push(h('p', { className: 'hb-err', key: 'error' }, error));
          body.push(h('p', { className: 'hb-note', key: 'hint' }, t('hint')));
        } else if (!live && !liveCard) {
          body.push(h('p', { className: 'hb-note', key: 'empty' }, t('empty')));
        } else {
          const hero = renderHero(liveCard);
          if (hero) body.push(hero);
          body.push(h(SessionMetrics, { key: 'session-metrics', live, scorecard: liveCard, language, t, costQuote }));
          if (!liveCard && live) {
            body.push(h('p', { className: 'hb-note', key: 'waiting' }, t('liveWaiting')));
          }
          // Detailed charts are secondary; keep only the compact live core metrics in this tab.
          const liveTag = liveCard && liveCard.composite && liveCard.composite.kind === 'observed'
            ? `ⓘ ${t('liveBadge')}${liveCard.partial ? ` · ${t('partial')}` : ''}`
            : liveCard && liveCard.partial
              ? t('partial')
              : null;
          body.push(
            h(CopyIdFooter, {
              key: 'session-foot',
              id: (liveCard && liveCard.runId) || sessionId,
              label: t('sessionLabel'),
              tag: liveTag,
              tagHint: t('notGradedHint'),
              t,
            }),
          );
        }
      }

      // ---- TAB 2: IMPORTED BENCHMARK RESULTS ----
      if (effectiveTab === 'results') {
        body.push(h('div', { className: 'hb-section', key: 'results-title' }, t('benchmarkCriteria')));
        if (benchmarkCards.length === 0) {
          body.push(h('p', { className: 'hb-note', key: 'results-empty' }, t('benchmarkEmpty')));
        } else {
          for (const card of benchmarkCards) {
            const coverage = card.coverage || {};
            body.push(h('div', { className: 'hb-core-result', key: card.runId },
              h('div', { className: 'hb-section' }, `${card.benchmark}${card.track ? ` · ${card.track}` : ''}`),
              h('div', { className: 'hb-core-note' }, `${t('benchmarkCoverage')}: ${coverage.scoredTasks ?? 0}/${coverage.expectedTasks ?? 0} · ${coverage.unscoredTasks ?? 0} ${t('benchmarkUnscored')}`),
              ...(card.metrics || []).map((metric) => h('div', { className: 'hb-core-metric', key: `${metric.id}-${metric.label}` },
                h('span', null, metric.label),
                h('b', null, metric.status === 'scored' ? `${metric.value} ${metric.unit || ''}` : t('benchmarkUnscored')),
              )),
            ));
          }
        }
      }

      // ---- TAB 3: SAVED SESSION / PROJECT HISTORY ----
      if (effectiveTab === 'history') {
        if (loading && !savedCard) {
          body.push(h('p', { className: 'hb-loading', key: 'history-loading' }, t('loading')));
        } else if (!savedCard) {
          body.push(h('p', { className: 'hb-note', key: 'history-empty' }, t('empty')));
        } else {
          body.push(h('div', { className: 'hb-sub', key: 'history-note' }, `${savedCard.mode === 'project' ? t('savedProject') : t('savedSession')} · ${savedCard.createdAt ? new Date(savedCard.createdAt).toLocaleString() : ''}`));
          body.push(h(SessionMetrics, { key: 'history-metrics', live: null, scorecard: savedCard, language, t, costQuote: null }));
          if (savedCard.mode === 'project') body.push(h('div', { className: 'hb-core-note', key: 'history-project' }, `${t('evidence')}: ${savedCard.dimensions?.evidence?.score ?? '—'} · ${t('effectiveness')}: ${savedCard.dimensions?.effectiveness?.score ?? '—'}`));
          body.push(h(CopyIdFooter, { key: 'history-foot', id: savedCard.runId, label: t('run'), tag: savedCard.composite?.kind === 'observed' ? `ⓘ ${t('notGraded')}` : null, tagHint: t('notGradedHint'), t }));
        }
      }

      // Core Results and History panels are rendered above.

      // Single compact header (no duplicate status dot or duplicate harness/model lines)
      const headerHarness = primaryCard && primaryCard.harness ? primaryCard.harness.name : null;
      const headerVersion = primaryCard && primaryCard.harness ? primaryCard.harness.version : null;
      const headerModel = effectiveTab === 'history' ? primaryCard?.harness?.model : live?.model || primaryCard?.harness?.model;
      const headerParts = [headerHarness, headerModel].filter(Boolean);
      const headerSub = headerParts.length > 0 ? headerParts.join(' · ') : t('open');
      const headerSubTitle = [headerHarness, headerVersion, headerModel].filter(Boolean).join(' · ');

      const header = h(
        'header',
        { className: 'hb-head', key: 'head' },
        h(
          'div',
          { className: 'hb-head-text' },
          h(
            'span',
            { className: 'hb-title' },
            live ? h('span', { className: 'hb-dot', style: { background: statusColor(live.status) }, 'aria-hidden': true }) : null,
            t('title'),
          ),
          h('span', { className: 'hb-sub', title: headerSubTitle || undefined }, headerSub),
        ),
        h(
          'div',
          { className: 'hb-actions' },
          h(
            'div',
            { className: 'hb-segbar', role: 'group', 'aria-label': t('language') },
            ...['vi', 'en'].map((code) =>
              h(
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
              ),
            ),
          ),
          h('button', { type: 'button', className: 'hb-icon', onClick: load, 'aria-label': t('refresh') }, t('refresh')),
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
      );
    }

    const TAB_ID = '@local/harness-bench/charts';
    const TAB_KIND = 'harness-bench';

    return {
      inject: ['slots'],
      apply(ctx) {
        const t = makeTranslator(ctx);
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
