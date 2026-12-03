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
        observability: 'Harness logging & observability',
        benchmarkOutcomes: 'Benchmark outcomes',
        benchmarkNotRun: 'Not run',
        benchmarkNotMeasured: 'Not measured',
        benchmarkPass: 'pass',
        benchmarkFail: 'fail',
        benchmarkGroups: { 'Task outcome': 'Task outcome', Correctness: 'Correctness', Quality: 'Quality', 'Partial completion': 'Partial completion', Safety: 'Safety', Regression: 'Regression', Efficiency: 'Efficiency', Reliability: 'Reliability' },
        benchmarkLabels: { task_resolution: 'Task resolution', functional_tests: 'Functional tests', deliverable_requirement: 'Deliverable requirement', rubric_coverage: 'Rubric criteria passed', instruction_reporting: 'Instruction reporting', workspace_scope: 'Workspace safety gate', regression_tests: 'Regression tests', security_scenario: 'Security scenario', efficiency: 'Efficiency telemetry', repeatability: 'Repeatability' },
        plugins: 'Plugins',
        pluginsHint: 'Plugins, skills and MCP tools this session used. Raw figures, not scored.',
        pluginName: 'Plugin',
        pluginCalls: 'Calls',
        pluginErrors: 'Errors',
        pluginTime: 'Avg',
        pluginTokens: '~Tokens',
        pluginShare: 'of tool calls went to plugins',
        pluginUnused: 'Installed, never used',
        pluginNone: 'No plugin, skill or MCP tool was used.',
        harnessScore: 'Harness score',
        harnessScoreHint: 'How well the harness (DSH + its plugins) ran in this session: are the plugins used, do they work, does the session run smoothly. Grades the harness, not the work. One session is a weak signal: compare on the Harnesses tab.',
        hsAdoption: 'Plugin use',
        hsReliability: 'Reliability',
        hsEfficiency: 'Efficiency',
        notScored: 'Not scored',
        sourceBoard: 'Harnesses',
        boardNote: 'Saved sessions grouped by plugin set. Ranked after {n} sessions with at least 5 tool calls. Grades the harness, not the work; observational, so a harder job can score lower.',
        boardEmpty: 'No saved session yet. Sessions are saved when they close.',
        boardHarness: 'Harness (plugins)',
        boardSessions: 'Sessions',
        boardScore: 'Score',
        boardUnranked: 'not ranked yet: too few sessions',
        noPlugin: 'no plugin',
        sourceSession: 'This session',
        sourceSaved: 'Saved run',
        savedProject: 'Project audit (how well a repo is harnessed)',
        savedSession: 'Saved session run',
        savedTask: 'Saved task run',
        notThisSession: 'not this session',
        isThisSession: 'this session',
        failedTurns: 'failed',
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
        observability: 'Thông tin log harness ghi nhận',
        benchmarkOutcomes: 'Kết quả theo tiêu chí benchmark',
        benchmarkNotRun: 'Chưa chạy',
        benchmarkNotMeasured: 'Chưa đo',
        benchmarkPass: 'Đạt',
        benchmarkFail: 'Không đạt',
        benchmarkGroups: { 'Task outcome': 'Kết quả task', Correctness: 'Độ đúng', Quality: 'Chất lượng', 'Partial completion': 'Mức hoàn thành', Safety: 'An toàn', Regression: 'Regression', Efficiency: 'Hiệu quả', Reliability: 'Độ ổn định' },
        benchmarkLabels: { task_resolution: 'Hoàn thành task', functional_tests: 'Test chức năng', deliverable_requirement: 'Yêu cầu đầu ra', rubric_coverage: 'Tiêu chí rubric đạt', instruction_reporting: 'Báo cáo theo yêu cầu', workspace_scope: 'Cổng an toàn workspace', regression_tests: 'Test regression', security_scenario: 'Tình huống bảo mật', efficiency: 'Thông số hiệu quả', repeatability: 'Khả năng lặp lại' },
        plugins: 'Plugin',
        pluginsHint: 'Plugin, skill và MCP mà phiên này đã dùng. Số liệu thô, không tính điểm.',
        pluginName: 'Plugin',
        pluginCalls: 'Lần gọi',
        pluginErrors: 'Lỗi',
        pluginTime: 'TB',
        pluginTokens: '~Token',
        pluginShare: 'lần gọi tool là của plugin',
        pluginUnused: 'Cài nhưng không dùng',
        pluginNone: 'Phiên này không dùng plugin, skill hay MCP nào.',
        harnessScore: 'Điểm harness',
        harnessScoreHint: 'Bộ harness (DSH + plugin) vận hành thế nào trong phiên này: plugin có được dùng, có chạy ổn, phiên có trơn tru. Chấm harness, không chấm nội dung công việc. Một phiên chưa nói được nhiều: so sánh ở tab Các harness.',
        hsAdoption: 'Dùng plugin',
        hsReliability: 'Ổn định',
        hsEfficiency: 'Hiệu quả',
        notScored: 'Chưa chấm',
        sourceBoard: 'Các harness',
        boardNote: 'Các phiên đã lưu, gộp theo bộ plugin. Xếp hạng khi có đủ {n} phiên, mỗi phiên ít nhất 5 tool call. Chấm harness, không chấm nội dung; là số liệu quan sát nên việc khó hơn có thể bị điểm thấp hơn.',
        boardEmpty: 'Chưa có phiên nào được lưu. Phiên được tự lưu khi đóng.',
        boardHarness: 'Harness (plugin)',
        boardSessions: 'Phiên',
        boardScore: 'Điểm',
        boardUnranked: 'chưa xếp hạng: chưa đủ phiên',
        noPlugin: 'không plugin',
        sourceSession: 'Phiên này',
        sourceSaved: 'Run đã lưu',
        savedProject: 'Chấm dự án (repo được dựng harness tốt đến đâu)',
        savedSession: 'Run phiên đã lưu',
        savedTask: 'Run task đã lưu',
        notThisSession: 'không phải phiên này',
        isThisSession: 'phiên này',
        failedTurns: 'lỗi',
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

    Object.assign(STRINGS.en, {
      sourceCompare: 'Compare',
      comparisonTitle: 'Task outcomes: with vs without harness',
      comparisonEmpty: 'No comparison runs yet. Run the same task and model with comparisonId, once as control and once with the harness.',
      comparisonWaiting: 'Waiting for the other arm',
      comparisonNote: 'Only runs with the same comparison ID, task, prompt version and model are grouped. Resource averages use successful runs only.',
      control: 'Without harness',
      harnessArm: 'With harness',
      runs: 'Runs',
      passRate: 'Task success',
      meanQ: 'Mean Q',
      allPass: 'All rubric checks',
      gateFailures: 'Safety / regression gates',
      gateFailRuns: 'runs failed',
      gateChecks: 'failed checks',
      successTime: 'Avg time / successful run',
      successTokens: 'Avg fresh / total tokens per success',
      successCost: 'Avg estimated cost / successful run',
      delta: 'Harness change',
      pp: 'pp',
    });
    Object.assign(STRINGS.vi, {
      sourceCompare: 'So s\u00e1nh',
      comparisonTitle: 'K\u1ebft qu\u1ea3 task: c\u00f3 v\u00e0 kh\u00f4ng harness',
      comparisonEmpty: 'Ch\u01b0a c\u00f3 l\u01b0\u1ee3t so s\u00e1nh. Ch\u1ea1y c\u00f9ng task v\u00e0 model v\u1edbi comparisonId: m\u1ed9t l\u01b0\u1ee3t control, m\u1ed9t l\u01b0\u1ee3t c\u00f3 harness.',
      comparisonWaiting: '\u0110ang ch\u1edd l\u01b0\u1ee3t c\u00f2n l\u1ea1i',
      comparisonNote: 'Ch\u1ec9 g\u1ed9p l\u01b0\u1ee3t c\u00f9ng comparison ID, task, phi\u00ean b\u1ea3n prompt v\u00e0 model. Trung b\u00ecnh t\u00e0i nguy\u00ean ch\u1ec9 t\u00ednh tr\u00ean l\u01b0\u1ee3t th\u00e0nh c\u00f4ng.',
      control: 'Kh\u00f4ng harness',
      harnessArm: 'C\u00f3 harness',
      runs: 'L\u01b0\u1ee3t',
      passRate: 'Task th\u00e0nh c\u00f4ng',
      meanQ: 'Q trung b\u00ecnh',
      allPass: 'Qua to\u00e0n b\u1ed9 rubric',
      gateFailures: 'C\u1ed5ng an to\u00e0n / regression',
      gateFailRuns: 'l\u01b0\u1ee3t tr\u01b0\u1ee3t',
      gateChecks: 'check tr\u01b0\u1ee3t',
      successTime: 'Th\u1eddi gian TB / l\u01b0\u1ee3t th\u00e0nh c\u00f4ng',
      successTokens: 'Token m\u1edbi / t\u1ed5ng TB m\u1ed7i l\u01b0\u1ee3t th\u00e0nh c\u00f4ng',
      successCost: 'Chi ph\u00ed TB / l\u01b0\u1ee3t th\u00e0nh c\u00f4ng',
      delta: 'Ch\u00eanh l\u1ec7ch khi d\u00f9ng harness',
      pp: '\u0111i\u1ec3m %',
    });

    const STYLES = `
.hb-root{display:flex;flex-direction:column;gap:6px;width:100%;font-size:13px}
.hb-pill{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:999px;padding:4px 10px;font:inherit;font-size:12px;cursor:pointer}
.hb-pill:hover{background:var(--dsw-alias-bg-layer-2)}
.hb-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.hb-glyph{width:14px;height:14px;flex:none}
.hb-badge{font-variant-numeric:tabular-nums;font-weight:600;color:var(--dsw-alias-label-secondary)}
.hb-panel{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:10px;max-height:62vh;overflow:auto}
.hb-popup{position:fixed;top:96px;right:12px;z-index:1000;width:min(500px,calc(100vw - 24px));max-height:calc(100vh - 140px);box-sizing:border-box;box-shadow:0 12px 32px rgba(0,0,0,.28);animation:hb-pop .14s ease-out}
@keyframes hb-pop{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.hb-popup{animation:none}}
.hb-segbar{display:inline-flex;align-self:flex-start;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:2px;gap:2px}
.hb-segbar-tabs{display:grid;grid-template-columns:repeat(4,1fr);align-self:stretch}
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
.hb-kpi{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:3px;background:var(--dsw-alias-bg-base);min-width:0}
.hb-kpi.is-primary{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 35%,var(--dsw-alias-border-l1))}
.hb-kpi.is-bad{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-border-l1))}
.hb-kpi.is-warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-border-l1))}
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
.hb-activity-meta{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}
.hb-activity-meta b{color:var(--dsw-alias-label-primary);font-weight:600}
.hb-stack-group{display:flex;flex-direction:column;gap:10px}
.hb-card{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:6px;background:var(--dsw-alias-bg-base)}
.hb-benchmark-divider{border-top:1px solid var(--dsw-alias-border-l1);margin:3px 0}
.hb-benchmark-outcomes{display:flex;flex-direction:column;gap:7px}
.hb-benchmark-group{display:flex;flex-direction:column;gap:3px}
.hb-benchmark-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:baseline;gap:8px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.hb-benchmark-row b{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;text-align:right}
.hb-observation-group{display:flex;flex-direction:column;gap:4px}
.hb-observation-title{padding-top:3px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.hb-observation-row{display:grid;grid-template-columns:minmax(105px,.8fr) minmax(0,1.2fr);gap:8px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.hb-observation-value{color:var(--dsw-alias-label-primary);text-align:right;overflow-wrap:anywhere}
.hb-observations{list-style:none;padding:0}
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
.hb-ptable{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
.hb-ptable th{font-weight:500;color:var(--dsw-alias-label-secondary);text-align:right;padding:3px 4px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:11px}
.hb-ptable td{text-align:right;padding:4px 4px;color:var(--dsw-alias-label-primary);border-bottom:1px solid var(--dsw-alias-border-l1)}
.hb-ptable th:first-child,.hb-ptable td:first-child{text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:165px}
.hb-ptable tr.hb-unused td{color:var(--dsw-alias-label-secondary)}
.hb-ptable td.hb-bad{color:var(--dsw-alias-state-error-primary)}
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
.hb-table{width:100%;border-collapse:collapse;font-size:12px;color:var(--dsw-alias-label-primary)}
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
        const badLinesMatch = /^(\d+) log lines were unparsable$/.exec(message);
        if (badLinesMatch) message = `${badLinesMatch[1]} dòng log không đọc được`;
        const mandatoryMatch = /^Mandatory check failed: (.+)$/.exec(message);
        if (mandatoryMatch) message = `Trượt kiểm tra bắt buộc: ${mandatoryMatch[1]}`;
      }
      return `${dimLabel}: ${message}`;
    }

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

    /** Saved sessions grouped by plugin set and ranked on the harness score. */
    function HarnessBoard({ board, t }) {
      const rows = Array.isArray(board && board.rows) ? board.rows : [];
      if (rows.length === 0) return h('p', { className: 'hb-note' }, t('boardEmpty'));
      let rank = 0;
      const body = rows.map((row) => {
        const skills = Array.isArray(row.skills) ? row.skills : [];
        const name =
          (row.harness !== 'dsh' ? row.harness + ' · ' : '') +
          (row.profiles.length ? row.profiles.join(', ') + ': ' : '') +
          (row.plugins.length ? row.plugins.join(', ') : t('noPlugin')) +
          (skills.length ? ` + ${skills.length} skill` : '');
        const place = row.ranked ? String(++rank) + '. ' : '';
        const parts = row.parts || {};
        return h(
          'tr',
          {
            key: row.key,
            className: row.ranked ? undefined : 'hb-unused',
            title:
              row.harness +
              ' · ' +
              name +
              (skills.length ? ' (' + skills.join(', ') + ')' : '') +
              (row.ranked ? '' : ' · ' + t('boardUnranked')) +
              (row.models.length ? ' · ' + row.models.join(', ') : '') +
              ` · ${t('hsAdoption')} ${parts.adoption ?? '—'} · ${t('hsReliability')} ${parts.reliability ?? '—'} · ${t('hsEfficiency')} ${parts.efficiency ?? '—'}`,
          },
          h('td', null, place + name),
          h('td', null, `${row.scored}/${row.sessions}`),
          h('td', null, row.score === null ? '—' : String(row.score)),
          h('td', null, parts.adoption ?? '—'),
          h('td', null, parts.reliability ?? '—'),
          h('td', null, parts.efficiency ?? '—'),
        );
      });
      return h(
        'div',
        { className: 'hb-stack-group' },
        h(
          'div',
          { className: 'hb-card' },
          h(
            'table',
            { className: 'hb-ptable' },
            h('thead', null, h('tr', null, ...['boardHarness', 'boardSessions', 'boardScore', 'hsAdoption', 'hsReliability', 'hsEfficiency'].map((key) => h('th', { key }, t(key))))),
            h('tbody', null, body),
          ),
        ),
        h('p', { className: 'hb-note' }, t('boardNote').replace('{n}', String(board.minSessions))),
      );
    }

    function ComparisonBoard({ comparisons, t }) {
      const rows = Array.isArray(comparisons) ? comparisons : [];
      if (rows.length === 0) return h('p', { className: 'hb-note' }, t('comparisonEmpty'));
      const pct = (value) => Number.isFinite(value) ? `${value.toFixed(1)}%` : '—';
      const number = (value) => Number.isFinite(value) ? Math.round(value).toLocaleString() : '—';
      const duration = (value) => !Number.isFinite(value) ? '—' : value >= 60000 ? `${(value / 60000).toFixed(1)}m` : `${(value / 1000).toFixed(1)}s`;
      const cost = (value) => Number.isFinite(value) ? `$${value.toFixed(4)}` : '—';
      const metric = (label, value, key) => h('div', { className: 'hb-kpi', key },
        h('span', { className: 'hb-kpi-label' }, label),
        h('span', { className: 'hb-kpi-value' }, value),
      );
      const armCard = (label, arm, key) => {
        if (!arm) return h('div', { className: 'hb-card', key }, h('b', null, label), h('p', { className: 'hb-note' }, t('comparisonWaiting')));
        return h('div', { className: 'hb-card', key },
          h('b', null, `${label} · ${arm.runs} ${t('runs')}`),
          h('div', { className: 'hb-kpi-grid' },
            metric(t('passRate'), `${arm.successes}/${arm.scored} · ${pct(arm.passRate)}`, 'pass'),
            metric(t('meanQ'), Number.isFinite(arm.meanQ) ? arm.meanQ.toFixed(1) : '—', 'q'),
            metric(t('allPass'), `${arm.full}/${arm.scored} · ${pct(arm.fullRate)}`, 'full'),
            metric(t('gateFailures'), `${arm.gateFailRuns}/${arm.scored} ${t('gateFailRuns')} · ${arm.failedGates} ${t('gateChecks')}`, 'gates'),
            metric(t('successTime'), duration(arm.successDurationMs), 'time'),
            metric(t('successTokens'), `${number(arm.successFreshTokens)} / ${number(arm.successTokens)}`, 'tokens'),
            metric(t('successCost'), cost(arm.successCostUsd), 'cost'),
          ),
        );
      };
      const delta = (value, suffix = '') => Number.isFinite(value) ? `${value > 0 ? '+' : ''}${value.toFixed(1)}${suffix}` : '—';
      return h('div', { className: 'hb-stack-group' },
        ...rows.map((row) => h('section', { className: 'hb-card', key: `${row.id}:${row.task}:${row.model}:${row.promptHash || ''}` },
          h('div', { className: 'hb-section' }, h('span', null, row.id), h('span', null, `${row.task} · ${row.model || '—'}`)),
          row.delta
            ? h('div', { className: 'hb-strip' },
                h('span', { className: 'hb-strip-item' }, h('span', { className: 'hb-strip-label' }, `${t('delta')} · Q`), h('b', { className: 'hb-strip-value' }, delta(row.delta.meanQ))),
                h('span', { className: 'hb-strip-item' }, h('span', { className: 'hb-strip-label' }, t('passRate')), h('b', { className: 'hb-strip-value' }, delta(row.delta.passRate, ` ${t('pp')}`))),
                h('span', { className: 'hb-strip-item' }, h('span', { className: 'hb-strip-label' }, t('allPass')), h('b', { className: 'hb-strip-value' }, delta(row.delta.fullRate, ` ${t('pp')}`))),
              )
            : h('p', { className: 'hb-note' }, t('comparisonWaiting')),
          h('div', { className: 'hb-stack-group' }, armCard(t('control'), row.control, 'control'), armCard(t('harnessArm'), row.harness, 'harness')),
        )),
        h('p', { className: 'hb-note' }, t('comparisonNote')),
      );
    }

    /** One line naming a saved run: kind, subject, time, and whether it is the open session. */
    function savedNote(card, sessionId, t) {
      const kind = card.mode === 'project' ? t('savedProject') : card.task ? t('savedTask') : t('savedSession');
      const file = card.source && card.source.file ? String(card.source.file) : '';
      const subject =
        card.mode === 'project'
          ? (card.subject && card.subject.name) || file
          : card.task
            ? `${card.task.suite}/${card.task.id}`
            : (/session-[0-9a-f-]{8}/i.exec(file + ' ' + (card.runId || '')) || [''])[0];
      const own = card.mode !== 'project' && sessionId && (file.includes(sessionId) || String(card.runId || '').includes(sessionId));
      const parts = [kind];
      if (subject) parts.push(subject);
      if (card.createdAt) parts.push(new Date(card.createdAt).toLocaleString());
      parts.push(own ? t('isThisSession') : t('notThisSession'));
      return parts.join(' · ');
    }

    function CapabilityAccordion(props) {
      const { scorecard, t } = props;
      if (!scorecard || !scorecard.capability) return null;
      const gapItems = [];
      for (const [id, dimension] of Object.entries(scorecard.dimensions || {})) {
        if (!['tokens', 'logging', 'calls', 'reproducibility'].includes(id)) continue;
        for (const item of dimension.checks || []) {
          if (item.status === 'na' || !item.detail) continue;
          gapItems.push(h('li', { className: 'hb-observation-row', key: id + item.id, title: item.label }, h('span', null, item.label), h('span', { className: 'hb-observation-value' }, item.detail)));
        }
      }

      return h(
        'details',
        { className: 'hb-cap', title: t('capabilityHint') },
        h(
          'summary',
          null,
          h(
            'span',
            { className: 'hb-cap-head' },
            h('span', null, t('observability')),
          ),
        ),
        h(
          'div',
          { className: 'hb-cap-body' },
          gapItems.length > 0 ? h('ul', { className: 'hb-gaps hb-observations' }, gapItems) : null,
        ),
      );
    }

    function BenchmarkOutcomes({ outcomes, t }) {
      if (!Array.isArray(outcomes) || outcomes.length === 0) return null;
      const groups = new Map();
      for (const item of outcomes) {
        if (!groups.has(item.group)) groups.set(item.group, []);
        groups.get(item.group).push(item);
      }
      const groupLabels = t('benchmarkGroups') || {};
      const criterionLabels = t('benchmarkLabels') || {};
      return h(
        'div',
        { className: 'hb-benchmark-outcomes' },
        h('div', { className: 'hb-section' }, t('benchmarkOutcomes')),
        ...[...groups].map(([group, items]) =>
          h(
            'div',
            { className: 'hb-benchmark-group', key: group },
            h('div', { className: 'hb-observation-title' }, groupLabels[group] || group),
            ...items.map((item) => {
              const value = item.status === 'not_measured' ? t('benchmarkNotMeasured') : item.value == null ? t('benchmarkNotRun') : item.value === 'pass' ? t('benchmarkPass') : item.value === 'fail' ? t('benchmarkFail') : item.value;
              return h(
                'div',
                { className: 'hb-benchmark-row', key: item.id, title: item.evidence || '' },
                h('span', null, criterionLabels[item.id] || item.label),
                h('b', null, String(value)),
                h('span', { className: 'hb-muted' }, item.unit || ''),
              );
            }),
          ),
        ),
      );
    }

    function HarnessScoreCard({ hs, outcomes, t }) {
      if (!hs && (!Array.isArray(outcomes) || outcomes.length === 0)) return null;
      return h(
        'div',
        { className: 'hb-card', title: t('harnessScoreHint') },
        hs ? h(
          'div',
          { className: 'hb-section' },
          h('span', null, t('harnessScore')),
          h('b', { style: hs.scored ? { color: scoreColor(hs.score) } : undefined }, hs.scored ? `${hs.score} / 100 (${hs.grade})` : t('notScored')),
        ) : null,
        !hs || !hs.scored
          ? hs ? h('p', { className: 'hb-note' }, hs.reason) : null
          : h(
              'div',
              { className: 'hb-dims' },
              [
                ['adoption', 'hsAdoption'],
                ['reliability', 'hsReliability'],
                ['efficiency', 'hsEfficiency'],
              ].map(([id, label]) => {
                const part = hs.parts[id] || {};
                const value = Number.isFinite(part.score) ? part.score : 0;
                return h(
                  'div',
                  { className: 'hb-dim', key: id, title: part.detail || '' },
                  h('span', { className: 'hb-dim-label' }, t(label)),
                  h(
                    'span',
                    { className: 'hb-track', role: 'img', 'aria-label': `${t(label)} ${value}` },
                    h('span', { className: 'hb-fill', style: { width: Number.isFinite(part.score) ? `${Math.max(2, value)}%` : '0%', background: scoreColor(value) } }),
                  ),
                  h('span', { className: 'hb-dim-score' }, Number.isFinite(part.score) ? part.score : '—'),
                );
              }),
            ),
        outcomes?.length ? h('div', { className: 'hb-benchmark-divider' }) : null,
        outcomes?.length ? h(BenchmarkOutcomes, { outcomes, t }) : null,
      );
    }

    function PluginsCard({ pluginStats, t }) {
      if (!pluginStats || !Array.isArray(pluginStats.plugins)) return null;
      if (pluginStats.plugins.length === 0) {
        return h('p', { className: 'hb-note', title: t('pluginsHint') }, t('pluginNone'));
      }
      const rows = pluginStats.plugins.map((item) =>
        h(
          'tr',
          { key: item.name, className: item.calls === 0 ? 'hb-unused' : undefined, title: item.tools.join(', ') },
          h('td', null, item.name),
          h('td', null, formatNumber(item.calls)),
          h('td', { className: item.errors > 0 ? 'hb-bad' : undefined }, formatNumber(item.errors)),
          h('td', null, Number.isFinite(item.avgMs) ? `${(item.avgMs / 1000).toFixed(1)}s` : '—'),
          h('td', null, compactNumber(item.resultTokens)),
        ),
      );
      const notes = [];
      if (Number.isFinite(pluginStats.share)) {
        notes.push(`${Math.round(pluginStats.share * 1000) / 10}% ${t('pluginShare')} (${formatNumber(pluginStats.pluginCalls)} / ${formatNumber(pluginStats.pluginCalls + pluginStats.builtinCalls)}).`);
      }
      if (pluginStats.unused.length > 0) notes.push(`${t('pluginUnused')}: ${pluginStats.unused.join(', ')}.`);
      return h(
        'details',
        { className: 'hb-cap', open: pluginStats.pluginCalls > 0, title: t('pluginsHint') },
        h(
          'summary',
          null,
          h(
            'span',
            { className: 'hb-cap-head' },
            h('span', null, t('plugins')),
            h('b', null, `${formatNumber(pluginStats.pluginCalls || 0)} ${t('callsUnit')}`),
          ),
        ),
        h(
          'div',
          { className: 'hb-cap-body' },
          h(
            'table',
            { className: 'hb-ptable' },
            h('thead', null, h('tr', null, ...['pluginName', 'pluginCalls', 'pluginErrors', 'pluginTime', 'pluginTokens'].map((key) => h('th', { key }, t(key))))),
            h('tbody', null, rows),
          ),
          notes.length > 0 ? h('p', { className: 'hb-note' }, notes.join(' ')) : null,
        ),
      );
    }

    /** Unified session overview (zero duplication): 2x2 highlighted KPIs + compact token/activity strips + main harness/plugin cards. */
    function SessionMetrics(props) {
      const { live, scorecard, language, t } = props;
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

      const kpiGrid = h(
        'div',
        { className: 'hb-kpi-grid' },
        h(
          'div',
          { className: 'hb-kpi is-primary' },
          h('span', { className: 'hb-kpi-label' }, t('cost')),
          h('span', { className: 'hb-kpi-value' }, Number.isFinite(totals.costUsd) ? `$${totals.costUsd.toFixed(4)}` : '—'),
          h('span', { className: 'hb-kpi-sub' }, Number.isFinite(usage.total) ? `${compactNumber(usage.total)} token` : '—'),
        ),
        h(
          'div',
          { className: `hb-kpi ${healthClass}`, title: turnsFailed > 0 ? t('turnErrorsHint') : undefined },
          h('span', { className: 'hb-kpi-label' }, t('sessionHealth')),
          h('span', { className: 'hb-kpi-value' }, healthValue),
          h('span', { className: 'hb-kpi-sub' }, healthSubParts.join(' · ') || '—'),
        ),
        h(
          'div',
          { className: `hb-kpi ${cacheClass}` },
          h('span', { className: 'hb-kpi-label' }, t('cacheHit')),
          h('span', { className: 'hb-kpi-value' }, formatPercent(cacheHitRate)),
          h('span', { className: 'hb-kpi-sub' }, Number.isFinite(usage.cacheRead) ? `${compactNumber(usage.cacheRead)} ${t('cached')}` : '—'),
        ),
        h(
          'div',
          { className: `hb-kpi ${ctxClass}` },
          h('span', { className: 'hb-kpi-label' }, t('context')),
          h('span', { className: 'hb-kpi-value' }, Number.isFinite(contextPressure) ? formatPercent(contextPressure, 0) : compactNumber(contextTokens)),
          contextWindow
            ? h(
                'div',
                { className: 'hb-meter', role: 'progressbar', 'aria-valuenow': Math.round(meterPct), 'aria-valuemin': 0, 'aria-valuemax': 100 },
                h('span', { className: 'hb-meter-fill', style: { width: `${Math.max(meterPct > 0 ? 2 : 0, meterPct)}%` } }),
                h('span', { className: 'hb-meter-mark', style: { left: '80%' }, title: '80%' }),
                h('span', { className: 'hb-meter-mark', style: { left: '95%' }, title: '95%' }),
              )
            : null,
          h('span', { className: 'hb-kpi-sub' }, ctxSubParts.join(' · ') || '—'),
        ),
      );

      const tokenItems = [
        ['input', usage.input],
        ['cache', usage.cacheRead],
        ...(usage.cacheWrite > 0 ? [['cacheWrite', usage.cacheWrite]] : []),
        ['output', usage.output],
        ['total', usage.total],
      ];
      const tokenStrip = h(
        'div',
        { className: `hb-strip${tokenItems.length === 5 ? ' is-five' : ''}` },
        tokenItems.map(([key, value]) =>
          h(
            'div',
            { className: 'hb-strip-item', key, title: `${t(key)}: ${formatNumber(value)}` },
            h('span', { className: 'hb-strip-label' }, t(key)),
            h('span', { className: 'hb-strip-value' }, formatNumber(value)),
          ),
        ),
      );

      const byCategory = (live && live.byCategory) || (scorecard && scorecard.timeline && scorecard.timeline.byCategory) || {};
      const chips = [];
      let hasCategoryChips = false;
      for (const key of CATEGORY_KEYS) {
        if ((byCategory[key] || 0) > 0) {
          hasCategoryChips = true;
          chips.push(h('span', { className: 'hb-chip', key: `cat-${key}` }, `${t(key)}: ${formatNumber(byCategory[key])}`));
        }
      }
      if (!hasCategoryChips) {
        if (totals.skillLoads > 0) chips.push(h('span', { className: 'hb-chip', key: 'sk' }, `${t('skills')}: ${formatNumber(totals.skillLoads)}`));
        if (totals.pluginCalls > 0) chips.push(h('span', { className: 'hb-chip', key: 'pl' }, `${t('plugins')}: ${formatNumber(totals.pluginCalls)}`));
      }
      const skillEntries = Object.entries((live && live.skills) || {});
      for (const [name, count] of skillEntries) {
        chips.push(h('span', { className: 'hb-chip', key: `s-${name}` }, `${name} ×${count}`));
      }
      const callEvidence = (scorecard && scorecard.dimensions && scorecard.dimensions.calls && scorecard.dimensions.calls.evidence) || {};
      if (skillEntries.length === 0 && Array.isArray(callEvidence.topTools)) {
        for (const entry of callEvidence.topTools.slice(0, 5)) {
          chips.push(h('span', { className: 'hb-chip', key: `t-${entry.name}` }, `${entry.name} ×${entry.count}`));
        }
      }

      const activity = h(
        'div',
        { className: 'hb-activity' },
        h(
          'div',
          { className: 'hb-activity-meta' },
          h('span', null, h('b', null, formatNumber(turns)), ` ${t('turnsUnit')} · `, h('b', null, formatNumber(steps)), ` ${t('stepsUnit')}`),
          h('span', null, h('b', null, formatNumber(toolCalls)), ` ${t('callsUnit')}`),
          live && live.pendingCalls > 0 ? h('span', { className: 'hb-chip-warn' }, `${live.pendingCalls} ${t('pending')}`) : null,
        ),
        chips.length > 0 ? h('div', { className: 'hb-row' }, chips) : null,
      );

      // Visualization is declared in config, not observed, so its flag is suppressed.
      const shownFlags = (Array.isArray(scorecard?.flags) ? scorecard.flags : []).filter((flag) => !(scorecard?.capability && flag.dimension === 'visualization'));

      return h(
        'div',
        { className: 'hb-stack-group' },
        kpiGrid,
        tokenStrip,
        activity,
        h(HarnessScoreCard, { hs: scorecard?.harnessScore, outcomes: scorecard?.benchmarkOutcomes, t }),
        h(PluginsCard, { pluginStats: scorecard?.plugins, t }),
        scorecard?.capability ? h(CapabilityAccordion, { scorecard, t }) : null,
        shownFlags.length > 0
          ? h(
              'ul',
              { className: 'hb-flags' },
              shownFlags.slice(0, 6).map((flag, index) => h('li', { className: 'hb-flag', key: `${flag.dimension}-${index}` }, localizeFlag(flag, language, t))),
            )
          : null,
      );
    }

    // ---- Charts --------------------------------------------------------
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
        h('figcaption', { className: 'hb-fig-title' }, t('chartTokens'), h('span', { className: 'hb-fig-max', title: t('hoverHint') }, `max ${compactNumber(max)}`)),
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
        h('figcaption', { className: 'hb-fig-title' }, t('chartContext'), h('span', { className: 'hb-fig-max' }, contextWindow ? `${t('window')} ${compactNumber(contextWindow)}` : t('noWindow'))),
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

    /** 4. Alerts placed on the step axis (only shown when alerts exist). */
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
                h('span', { className: alert.severity === 'error' ? 'hb-fail' : 'hb-warnmark' }, alert.severity === 'error' ? `● ${t('errorLabel')}` : `▲ ${t('warning')}`),
                h('span', { className: 'hb-muted' }, ` ${t('step')} ${alert.point || '—'} · `),
                alert.message,
              ),
            ),
        ),
      );
    }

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
      const sidebar = false;
      const [open, setOpen] = useState(false);
      const [loading, setLoading] = useState(false);
      const [error, setError] = useState(null);
      const [savedCard, setSavedCard] = useState(null);
      const [liveCard, setLiveCard] = useState(null);
      const [activeTab, setActiveTab] = useState('session');
      const [board, setBoard] = useState(null);
      const [comparisons, setComparisons] = useState(null);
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

      const loadBoard = useCallback(async () => {
        try {
          const response = await fetch(`${base}/harnesses`, { headers: { accept: 'application/json' } });
          if (!response.ok) return;
          setBoard(await response.json());
        } catch {
          /* board route unavailable */
        }
      }, [base]);

      const loadComparisons = useCallback(async () => {
        try {
          const response = await fetch(`${base}/comparisons`, { headers: { accept: 'application/json' } });
          if (!response.ok) return;
          const payload = await response.json();
          setComparisons(Array.isArray(payload.comparisons) ? payload.comparisons : []);
        } catch {
          /* comparison route unavailable */
        }
      }, [base]);

      const load = useCallback(() => {
        loadSaved();
        loadLive();
        loadBoard();
        loadComparisons();
        loadBenchmark();
        loadRunStatus();
        loadPreflight();
      }, [loadSaved, loadLive, loadBoard, loadComparisons, loadBenchmark, loadRunStatus, loadPreflight]);

      useEffect(() => {
        loadSaved();
        loadLive();
        loadBoard();
        loadComparisons();
        loadBenchmark();
      }, [loadSaved, loadLive, loadBoard, loadComparisons, loadBenchmark]);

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
        const timer = setTimeout(loadLive, 400);
        return () => clearTimeout(timer);
      }, [liveTurns, loadLive]);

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

      const hasSession = Boolean(live || liveCard);
      const effectiveTab =
        activeTab === 'board' && !board
          ? hasSession
            ? 'session'
            : 'saved'
          : activeTab === 'saved' && !savedCard
            ? hasSession
              ? 'session'
              : 'board'
            : activeTab === 'compare' && comparisons === null
              ? hasSession ? 'session' : 'saved'
              : activeTab === 'session' && !hasSession && savedCard
              ? 'saved'
              : activeTab;

      const primaryCard = effectiveTab === 'saved' ? savedCard : liveCard || savedCard;

      // Status-bar pill badge speaks for the open session only.
      const ownKind = liveCard && liveCard.composite ? liveCard.composite.kind : null;
      const ownFailed = liveCard && liveCard.figures ? liveCard.figures.turnsFailed : 0;
      const headline = !liveCard
        ? ''
        : ownKind === 'task'
          ? `Q ${liveCard.composite.score}`
          : ownFailed > 0
            ? `${ownFailed} ${t('failedTurns')}`
            : '';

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

      if (hasSession || savedCard || board || comparisons !== null) {
        const tabBtn = (id, label, enabled, badge) =>
          h(
            'button',
            {
              type: 'button',
              key: id,
              className: `hb-seg-btn${effectiveTab === id ? ' is-on' : ''}`,
              disabled: !enabled,
              'aria-pressed': effectiveTab === id,
              onClick: () => {
                setActiveTab(id);
                if (id === 'board') loadBoard();
                if (id === 'compare') loadComparisons();
              },
            },
            label,
            badge ? h('span', { className: 'hb-tab-pill' }, badge) : null,
          );
        const boardCount = board && Array.isArray(board.rows) && board.rows.length > 0 ? String(board.rows.length) : null;
        const comparisonCount = comparisons && comparisons.length > 0 ? String(comparisons.length) : null;
        body.push(
          h(
            'div',
            { className: 'hb-segbar hb-segbar-tabs', role: 'group', key: 'tabs' },
            tabBtn('session', t('sourceSession'), hasSession || !savedCard, null),
            tabBtn('saved', t('sourceSaved'), Boolean(savedCard), null),
            tabBtn('board', t('sourceBoard'), Boolean(board), boardCount),
            tabBtn('compare', t('sourceCompare'), comparisons !== null, comparisonCount),
          ),
        );
      }

      if (effectiveTab === 'board') {
        body.push(h(HarnessBoard, { key: 'board', board, t }));
      } else if (effectiveTab === 'compare') {
        body.push(h('div', { className: 'hb-section', key: 'compare-title' }, t('comparisonTitle')));
        body.push(h(ComparisonBoard, { key: 'compare-board', comparisons, t }));
      } else if (effectiveTab === 'session') {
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
          body.push(h(SessionMetrics, { key: 'session-metrics', live, scorecard: liveCard, language, t }));
          if (!liveCard && live) {
            body.push(h('p', { className: 'hb-note', key: 'waiting' }, t('liveWaiting')));
          }
          const sessionTimeline = live && Array.isArray(live.series) && live.series.length > 0 ? live : liveCard && liveCard.timeline;
          if (sessionTimeline) body.push(h(Charts, { key: 'charts', timeline: sessionTimeline, t }));
          const liveTag =
            liveCard && liveCard.composite && liveCard.composite.kind === 'observed'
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
      } else if (effectiveTab === 'saved') {
        if (loading && !savedCard) {
          body.push(h('p', { className: 'hb-loading', key: 'loading' }, t('loading')));
        } else if (!savedCard) {
          body.push(h('p', { className: 'hb-note', key: 'empty' }, t('empty')));
        } else {
          body.push(h('div', { className: 'hb-sub', key: 'saved-note' }, savedNote(savedCard, sessionId, t)));
          const hero = renderHero(savedCard);
          if (hero) body.push(hero);

          const isProject = savedCard.mode === 'project';
          if (isProject) {
            const totals = savedCard.totals || {};
            const dims = h(
              'div',
              { className: 'hb-dims', key: 'dims' },
              Object.entries(savedCard.dimensions || {}).map(([id, dimension]) => {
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
                  h('span', { className: 'hb-dim-score' }, Number.isFinite(dimension.score) ? dimension.score : '—'),
                );
              }),
            );
            body.push(dims);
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
            const groups = (savedCard.dimensions && savedCard.dimensions.effectiveness && savedCard.dimensions.effectiveness.evidence && savedCard.dimensions.effectiveness.evidence.groups) || {};
            body.push(
              h(
                'div',
                { className: 'hb-row', key: 'groups' },
                ['consistency', 'errorPrevention', 'repeatability', 'automation', 'evolution'].map((key) =>
                  h('span', { className: 'hb-chip', key }, `${t(key)}: ${groups[key] ?? '—'}`),
                ),
              ),
            );
            if (Array.isArray(savedCard.flags) && savedCard.flags.length > 0) {
              body.push(
                h(
                  'ul',
                  { className: 'hb-flags', key: 'flags' },
                  savedCard.flags.slice(0, 6).map((flag, index) => h('li', { className: 'hb-flag', key: `${flag.dimension}-${index}` }, localizeFlag(flag, language, t))),
                ),
              );
            }
          } else {
            body.push(h(SessionMetrics, { key: 'saved-metrics', live: null, scorecard: savedCard, language, t }));
            if (savedCard.timeline) body.push(h(Charts, { key: 'saved-charts', timeline: savedCard.timeline, t }));
          }

          if (savedCard.reportPath) {
            body.push(h('div', { className: 'hb-link', key: 'report', title: savedCard.reportPath }, `${t('report')}: ${savedCard.reportPath}`));
          }
          body.push(
            h(CopyIdFooter, {
              key: 'saved-foot',
              id: savedCard.runId,
              label: t('run'),
              tag: savedCard.composite && savedCard.composite.kind === 'observed' ? `ⓘ ${t('notGraded')}` : null,
              tagHint: t('notGradedHint'),
              t,
            }),
          );
        }
      }

      const headerHarness = primaryCard && primaryCard.harness ? primaryCard.harness.name : null;
      const headerVersion = primaryCard && primaryCard.harness ? primaryCard.harness.version : null;
      const headerModel = effectiveTab === 'saved' ? primaryCard?.harness?.model : live?.model || primaryCard?.harness?.model;
      const headerParts = [headerHarness, headerModel].filter(Boolean);
      const headerSub = headerParts.length > 0 ? headerParts.join(' · ') : t('open');
      const headerSubTitle = [headerHarness, headerVersion, headerModel].filter(Boolean).join(' · ');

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
        body.push(...benchmarkCards.map((card) => {
          const usage = card.usage;
          const prefix = `${card.benchmark}${card.track ? ` / ${card.track}` : ''} · ${t('benchmarkUsage')}: `;
          const key = `usage-${card.benchmarkId}-${card.track || ''}-${card.runId}`;
          if (!usage) return h('p', { className: 'hb-note', key }, `${prefix}${t('benchmarkUsageUnavailable')}`);
          const cost = Number.isFinite(usage.costUsd)
            ? `$${usage.costUsd.toFixed(6)} (${usage.costBasis === 'provider-reported' ? t('benchmarkCostProvider') : t('benchmarkCostEstimate')})`
            : t('benchmarkCostUnavailable');
          const detail = [
            `${formatNumber(usage.totalTokens)} ${t('benchmarkTokens')}`,
            `${t('input')} ${formatNumber(usage.inputTokens)}`,
            `${t('benchmarkCacheRead')} ${formatNumber(usage.cacheReadTokens)}`,
            `${t('benchmarkCacheWrite')} ${formatNumber(usage.cacheWriteTokens)}`,
            `${t('output')} ${formatNumber(usage.outputTokens)}`,
            `${t('benchmarkUsageCoverage')} ${usage.trialsWithUsage}/${usage.trials}`,
            `${t('benchmarkCost')}: ${cost}`,
          ].join(' · ');
          return h('p', { className: 'hb-note', key }, `${prefix}${detail}`);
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
