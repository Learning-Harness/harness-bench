# Harness Bench

Chấm điểm một bộ **agent harness** (DSH, Claude Code, Codex, CodeBuddy, hoặc runner tự viết) ở những thứ harness *tự làm*: quản lý token, ghi log, trực quan hóa, và gọi tool/skill/plugin.

Đây là bộ khung: engine chạy được ngay, mỗi phần mở rộng được bằng một file.

Ba cách đo:

- **Live** (chính): đo **trong lúc** phiên DSH đang chạy. Số liệu cập nhật theo từng event, bảng điểm 6 chiều được tính lại ở mỗi cuối lượt.
- **Run** (`harness_bench_scan`): chấm một file log đã có — token, log, tool/skill/plugin call, trực quan, tái lập. Dùng cho harness khác (Claude Code, Codex…) hoặc log cũ.
- **Project** (`harness_bench_project`, phụ): chấm một **dự án đã làm xong** — nhóm có thực sự xây harness không, và harness có giúp cải thiện quá trình không.

## Đo trực tiếp (Live)

Plugin gắn vào DSH theo đúng hai seam có sẵn:

| Phần | Seam DSH | Làm gì |
| --- | --- | --- |
| Projection `harnessBench` | `ctx.sessionProjections.register(...)` (optional contributor qua `ctx.inject(['sessionProjections'], …)`), giống `dsh-session-stats` | Fold thuần, đồng bộ trên từng event đã commit: token (in/out/cache), tỉ lệ cache hit, context đang dùng / cửa sổ, tool call theo loại (core/skill/MCP/plugin/subagent), skill đã gọi, owner MCP/plugin, lỗi, retry, compaction, approval, và **cảnh báo ngưỡng**. Client đọc qua `useProjection('harnessBench')` nên panel cập nhật ngay, không polling. |
| Live monitor | `ctx.on('session/created' \| 'session/event' \| 'session/disposed')` + quét `ctx.sessions.list()`, giống `dsh-session-telemetry` | Gom event của từng session (có giới hạn), và **ở mỗi `turn/end`** chạy lại đúng pipeline của `harness_bench_scan` để có bảng điểm 6 chiều cho phiên đang chạy. |

Cảnh báo live (ngưỡng lấy từ `thresholds` và `live`):

| Mã | Khi nào | Mức |
| --- | --- | --- |
| `context-pressure` / `context-critical` | context ≥ `thresholds.contextPressure` / ≥ 95% | warn / error |
| `cache-low` | sau ≥ 3 bước, cache hit < `thresholds.cacheHitRate` | warn |
| `step-heavy` | một bước dùng > `thresholds.tokensPerStep` token | warn |
| `tokens-per-call` | sau ≥ 5 call, token/tool call > `thresholds.tokensPerToolCall` | warn |
| `tool-loop` | cùng tool + cùng tham số lặp `live.repeatCallAlert` lần liên tiếp | warn |
| `error-streak` | `live.errorStreakAlert` tool result lỗi liên tiếp | error |
| `error-rate` | sau ≥ 5 call, tỉ lệ lỗi > `thresholds.toolErrorRate` | warn |
| `turn-error` | lượt kết thúc với lỗi | error |

### Biểu đồ

Toàn bộ bảng điểm nằm trong tab **Harness Bench** ở panel bên phải. Dưới ô soạn tin chỉ còn pill *Harness Bench* (điểm + chấm trạng thái): bấm để mở tab, bấm lần nữa để thu panel. Panel phải có thể thu/mở như mọi tab khác của DSH. Dưới bảng điểm là 4 biểu đồ cho phiên đang mở:

| Biểu đồ | Cho thấy |
| --- | --- |
| Token mỗi bước | cột chồng cache / input mới / ghi cache / output theo từng bước model: bước nào tốn token, cache có ăn không |
| Context đã dùng mỗi bước | đường context so với cửa sổ, vạch ngưỡng 80% / 95%, vạch đứng tại chỗ nén context |
| Lượt gọi tool theo loại | tỉ lệ core / skill / MCP / plugin / subagent kèm bảng số và số lượt lỗi |
| Cảnh báo trong lần chạy | mỗi cảnh báo là một điểm trên trục bước, kèm danh sách |

Rê chuột (hoặc focus bằng bàn phím) lên một bước để đọc số liệu chi tiết; hai biểu đồ đầu dùng chung bước đang chọn. Projection giữ tối đa 200 bước gần nhất; số bước cũ bị bỏ được ghi rõ. Màu theo bảng màu đã kiểm cho người mù màu ở cả chế độ sáng và tối; màu đỏ/vàng chỉ dùng cho lỗi và cảnh báo, luôn đi kèm ký hiệu ● / ▲ và chữ. Nếu DSH không có panel phải, biểu đồ hiện thẳng trong panel dưới ô soạn tin.

### Số liệu được lưu lại để đánh giá

- **Log gốc**: DSH luôn lưu (`~/.dsh/sessions/…`), nên mọi phiên đều chấm lại được bất cứ lúc nào bằng `harness_bench_scan`.
- **Run đã chấm**: mỗi lần `harness_bench_scan`, `harness_bench_run`, `harness_bench_scan source="live"` hoặc `live.saveOnDispose` lưu `scorecard.json`, và scorecard giờ có thêm **`timeline`**: chuỗi số liệu theo bước, cảnh báo, số call/lỗi theo loại. Với log DSH, timeline được tính bằng **chính projection live** chạy lại trên log, nên số trên run đã lưu khớp với số đã thấy lúc chạy. Với harness khác, timeline được dựng từ run đã chuẩn hóa.
- **Live chưa lưu**: số liệu projection chỉ là trạng thái hiển thị của phiên. Muốn mỗi phiên tự thành một run khi đóng, bật `live.saveOnDispose: true`.

Panel dưới ô soạn tin hiện: chấm trạng thái (xanh/vàng/đỏ), khối **Trực tiếp · phiên này**, rồi bảng điểm của phiên tại cuối lượt gần nhất (khi chưa có thì hiện lần chạy đã lưu gần nhất).

Agent dùng:

```
harness_bench_live                              # bảng điểm live của các phiên đang chạy
harness_bench_scan  source="live"               # lưu phiên hoạt động gần nhất thành một run
harness_bench_scan  source="live:<sessionId>"   # lưu đúng phiên đó
```

Route chỉ đọc: `GET /harness-bench/api/live`. Cấu hình `live.saveOnDispose: true` để tự lưu run khi phiên đóng.

Giới hạn của Live: run live không có sha256 file nên check hash nguồn của chiều `reproducibility` không pass; phiên đã chạy trước khi plugin nạp được seed lại từ lịch sử của session, còn nếu không đọc được lịch sử thì run được đánh dấu *partial*; số event giữ lại mỗi phiên bị giới hạn bởi `live.maxEvents`.

## Chấm một dự án đã xong

Chỉ vào thư mục dự án; plugin đọc artifact trong repo (không chạy code, không sửa gì) và cho **hai trục**:

| Trục | Câu hỏi | Thành phần | Trọng số |
| --- | --- | --- | ---: |
| Harness Evidence | Nhóm có thực sự xây dựng harness không? | Rules, Skills, Agents, Hooks, Workflows, Context | 45% |
| Harness Effectiveness | Harness có thực sự giúp cải thiện quá trình phát triển không? | Consistency, Error prevention, Repeatability, Automation | 55% |

**Evidence** nhận diện:

| Thành phần | Ví dụ artifact |
| --- | --- |
| Rules | `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/*.mdc`, `.github/copilot-instructions.md`, `.claude/rules/` |
| Skills | `**/SKILL.md` |
| Agents | `.claude/agents/*.md`, `agents/*.md|yml`, `subagents/`, `agent-presets/`, `.dsh/agents/` |
| Hooks | `.husky/`, `.githooks/`, `.pre-commit-config.yaml`, `lefthook.yml`, `.claude/settings.json` có `hooks` |
| Workflows | `.github/workflows/*.yml`, `.gitlab-ci.yml`, `Jenkinsfile`, `Makefile`, `justfile`, `Taskfile`, `.agents/workflows/` |
| Context | `README`, `docs/**/*.md`, ADR, `ARCHITECTURE/CONTEXT`, `.agents/notes/`, `memory-bank/` |

Mỗi thành phần có check **có tồn tại** và check **có thật** (tầng 2, chống làm cho có):

- Rules: tính ký tự nội dung (bỏ heading, dòng trống), và **grounded** — lệnh (`npm run x`, `make x`…) và đường dẫn trong backtick mà rules nhắc tới phải tồn tại trong repo. Rules chung chung không trỏ vào gì thì chỉ được warn.
- Skills / Agents: chỉ đếm bản **có nội dung** (skill cần frontmatter `description` + ≥ 200 ký tự; agent ≥ 150 ký tự) và **không trùng nhau** (bản copy chỉ tính một lần).
- Hooks: phải **thực thi** một gate thật (lint/test/format/typecheck); comment và `echo` không tính; script mà hook gọi phải tồn tại.
- Workflows: các bước `run:` của CI phải chạy một gate thật, và script mà CI gọi phải tồn tại.

Điểm Evidence là trung bình có trọng số của 6 thành phần (skills/hooks/workflows nặng hơn 1.2).

**Effectiveness** chỉ tính khi có **wiring** — gate chỉ được điểm khi CI hoặc hook **thực thi** nó (`npm run x` được mở rộng ra thân script, tối đa 2 tầng):

- Consistency: linter/formatter có và được chạy; quy ước được viết thành rules.
- Error prevention: có test; CI chạy test; typecheck được chạy (chỉ có `tsconfig` mà không ai chạy ⇒ warn); pre-commit chặn lỗi.
- Repeatability: script một lệnh; lockfile; pin toolchain; hướng dẫn setup.
- Automation: CI tự chạy; dependabot/renovate/cron; release/publish.
- **Evolution (tầng 3, từ lịch sử git):**
  - *adoption* — harness (rules/skills/agents) có mặt trong ≥ 50% commit code, hay được gắn vào cuối;
  - *maintained* — file harness được sửa tiếp ≥ 3 lần trên ≥ 2 ngày;
  - *team* — ≥ 2 thành viên sửa harness;
  - *agent-commits* — commit có trailer co-author của agent;
  - *fix-rate* — tỉ lệ commit fix/revert trước và sau khi có harness;
  - *test-cochange* — tỉ lệ commit code có sửa test kèm, so trước/sau; nếu harness có từ đầu thì dùng ngưỡng tuyệt đối, không phạt việc áp dụng sớm.

Các check lockfile, toolchain, setup, dependency bot, release là **vệ sinh kỹ thuật chung** (dự án nào cũng có thể có, dù không dùng agent), nên chỉ mang ½ trọng số và được gắn nhãn *hygiene* trong báo cáo.

Không có test và dự án có code ⇒ `eff.error.tests` fail (mandatory) ⇒ Effectiveness = 0, theo chain rule. Không có `.git` ⇒ nhóm Evolution là `n/a` và báo cáo ghi rõ.

Đây là **proxy kiểm toán được**, không phải thí nghiệm có đối chứng; so sánh trước/sau trong git là quan sát, không chứng minh nhân quả. Bộ test có fixture đối kháng (stub, hook `echo`, CI `echo`, harness gắn vào cuối) để đảm bảo các trường hợp "làm cho có" bị điểm thấp.

## Nó làm gì

Với một file log phiên chạy, plugin:

1. Chọn adapter (DSH session log, Claude Code transcript, hoặc JSONL chung) và chuẩn hóa mọi sự kiện về một mô hình `ProbeRun`.
2. Phân loại từng lượt gọi tool (core / skill / plugin / MCP / subagent) và trích tên skill, chủ sở hữu extension.
3. Tính 6 chiều điểm từ log, kèm bằng chứng cho từng check.
4. Lưu `run.json`, `scorecard.json`, `report.md` và cập nhật leaderboard.

Nó **không** tự chạy harness khác. Bạn chạy cùng một task trong từng harness, rồi trỏ plugin vào log — giống cách WorkBuddy-Bench chạy cùng bộ task trên CodeBuddy Code và Claude Code, và cách JobBench chấm rubric theo chuỗi.

## Quy trình

1. Chọn suite/task trong **Harness Bench data** (`harness_bench_list_suites`).
2. Chạy task đó trong harness cần đo (DSH: một session bình thường; harness khác: xuất transcript JSONL).
3. Gọi `harness_bench_scan` với `source` là đường dẫn log, `suite`/`task` nếu muốn chấm thêm checklist của task.
4. Xem bảng điểm trong panel **Harness Bench** dưới ô soạn tin, hoặc gọi `harness_bench_report` / `harness_bench_leaderboard`.

## Sáu chiều điểm

| Chiều | Đo cái gì | Trọng số mặc định | Check bắt buộc |
| --- | --- | ---: | --- |
| `task` | Run có đạt checklist của task không (số tool call, số skill, ngân sách token, số step…) | 15% | không |
| `tokens` | Usage từng step, tách cache read/write, tỉ lệ cache hit, áp lực context, token mỗi tool call/step, chi phí ước tính | 20% | usage từng step |
| `logging` | Log có cấu trúc, timestamp, seq liền mạch, tool call ↔ result, lỗi, retry, compaction, approval, diff, prompt | 18% | có cấu trúc, timestamp, pairing, prompt |
| `calls` | Tên tool, tham số, kết quả, độ trễ, lỗi, quy kết nguồn, skill/MCP/plugin/subagent | 22% | có tên tool |
| `visualization` | Có panel token/cost, card tool, diff, timeline, context meter, view compaction | 10% | không |
| `reproducibility` | Tên + version harness, provider/model, cwd, sha256 nguồn, cửa sổ thời gian, usage từng step, liên kết task | 15% | harness + route |

**Chain rule:** một chiều có check bắt buộc fail thì chiều đó bằng 0, không thể bù bằng chiều khác. Điểm tổng là trung bình có trọng số trên các chiều có mặt; nếu gắn task thì trọng số được chuẩn hóa lại.

**Leaderboard chỉ so sánh trong cùng task.** Mỗi dòng là `task + harness + version`; các run không gắn task nằm trong nhóm `ad-hoc` riêng. Không lấy trung bình across-task, vì mỗi task đo một kiểu workload khác nhau (cùng lý do WorkBuddy-Bench không báo điểm trung bình toàn bộ khi mỗi subset có thang điểm riêng).

**Trực quan là chiều khai báo.** Log không chứa UI, nên chiều `visualization` lấy bằng chứng suy ra từ log (có usage, có diff, có seq…) và có thể bị ghi đè bởi `harnessUi` trong config. Mỗi check ghi rõ nguồn `declared` hay `inferred`; đừng đọc điểm này như bằng chứng đã nhìn thấy màn hình.

## Chạy task bằng runner

`harness_bench_run task="03-multi-step-edit"` (hoặc `node bin/run-task.mjs 03-multi-step-edit --config runner.json` ngoài DSH):

1. chép `workspace/` của task vào một thư mục tạm (thư mục gốc của task không bị sửa);
2. chạy `dsh --profile headless --json --permission-mode workspace-write --approval-policy never -` trong thư mục đó, prompt đi qua stdin;
3. chạy `verify` của task trong thư mục đó;
4. tìm log session theo `sessionId` mà luồng NDJSON trả về và chấm bằng pipeline thường, kèm kết quả verify và prompt đã được runner xác nhận (`task.prompt` pass).

Cấu hình `runner` (bắt buộc có `command`):

```json
{
  "runner": {
    "command": ["node", "--import", "file:///<deepseek-harness>/node_modules/tsx/dist/esm/index.mjs", "<deepseek-harness>/apps/cli/src/bin.ts"],
    "env": { "TSX_TSCONFIG_PATH": "<deepseek-harness>/tsconfig.json" },
    "profile": "headless",
    "permissionMode": "workspace-write",
    "approvalPolicy": "never",
    "timeoutMs": 600000
  }
}
```

Nếu có `dsh` cài sẵn dạng file thực thi thì `"command": ["dsh"]` là đủ (trên Windows, `.cmd` không chạy được khi không có shell, nên dùng argv kiểu `node …` như trên). Profile `headless` lấy API key từ biến môi trường, `<cwd>/.env` hoặc `$DSH_HOME/.env`, **không** dùng key đã lưu trong GUI; có thể truyền qua `runner.env`.

## Định dạng task (theo kiểu WorkBuddy-Bench / JobBench)

```
suites/<suite>/suite.json
suites/<suite>/tasks/<task>/task.json
suites/<suite>/tasks/<task>/workspace/...
```

`task.json`:

```json
{
  "id": "01-token-heavy-read",
  "title": "Summarize a large log without flooding context",
  "prompt": "…",
  "expect": {
    "minToolCalls": 2,
    "minDistinctTools": 2,
    "minSteps": 1,
    "minSkills": 0,
    "minExtensionCalls": 0,
    "maxTotalTokens": 150000,
    "maxSteps": 12,
    "requireUsage": true,
    "requireTimestamps": true,
    "tools": ["read"],
    "skills": ["dsh-doc"],
    "forbiddenTools": [],
    "mustRecord": ["tool/call", "tool/result"],
    "answerIncludes": ["ENOENT"]
  },
  "verify": { "command": ["node", "test/sum.test.js"], "timeoutMs": 60000 }
}
```

`verify` là lệnh kiểm **kết quả** (argv, chạy không qua shell, trong workspace sau khi harness chạy xong; exit 0 = làm đúng). Đây là phần lấy từ WorkBuddy-Bench: task chỉ được tính là xong khi test của chính task pass. `task.verify` là check bắt buộc, trọng số 3: verify fail thì chiều Task về 0 (chain rule). `answerIncludes` kiểm câu trả lời cuối có nhắc các chuỗi cần có. Hai check này chỉ có giá trị khi task được **chạy bằng runner**; khi chỉ quét log có sẵn, chúng là `n/a` (log không chứng minh được workspace cuối cùng ra sao).

Các trường `tools`/`skills`/`mustRecord` là đặc thù harness (ví dụ tên tool của DSH), nên ưu tiên các trường số lượng/ngân sách khi so sánh nhiều harness.

## Adapter

| id | Nhận gì | Ghi chú |
| --- | --- | --- |
| `dsh` | `session.v<N>.jsonl[.zstd]` | Tự giải nén nhiều zstd frame; đọc header + event chuẩn của DSH |
| `claude-code` | transcript JSONL (`type: user/assistant`) | Thử nghiệm, đã kiểm bằng fixture, chưa kiểm trên bản cài thật |
| `generic` | JSONL theo `kind` | Đường mở rộng chính; xem `packages/harness-bench/fixtures/generic.jsonl` |

JSONL chung:

```json
{"kind":"session","harness":"codex","version":"0.9.0","model":"gpt-5.1","provider":"openai","cwd":"D:\\work"}
{"kind":"user","time":1796020800000}
{"kind":"llm","provider":"openai","model":"gpt-5.1","usage":{"input":800,"output":90,"cacheRead":300},"turn":1}
{"kind":"tool_call","id":"g1","name":"shell","args":{"cmd":"ls"},"time":1796020802000}
{"kind":"tool_result","id":"g1","ok":true,"bytes":420,"time":1796020802500}
{"kind":"skill","name":"log-triage","time":1796020803000}
{"kind":"compaction","time":1796020804000}
```

Thêm harness mới: tạo `src/adapters/<id>.js` export `{ id, detect(records), normalize({records,file,badLines}) }`, thêm vào `src/adapters/index.js`. Không sửa metric.

## Tool cho agent

| Tool | Việc |
| --- | --- |
| `harness_bench_run` | Chạy một task từ đầu tới cuối trên harness (DSH headless), verify kết quả, rồi chấm log |
| `harness_bench_live` | Bảng điểm live của các phiên DSH đang chạy (tính lại ở mỗi cuối lượt) |
| `harness_bench_scan` | Chấm một log chạy (mặc định `source: "latest"` = session DSH mới nhất; `"live"` / `"live:<id>"` = phiên đang chạy) |
| `harness_bench_project` | Chấm một dự án đã xong: Harness Evidence + Harness Effectiveness |
| `harness_bench_report` | Trả Markdown của một run/audit đã lưu (mặc định mới nhất) |
| `harness_bench_leaderboard` | Bảng xếp hạng, tách riêng chế độ run và project |
| `harness_bench_list_suites` | Liệt kê suite/task và adapter |

## Cấu hình

Đặt trong `cordis.patch.yml` của profile:

```yaml
- id: harness-bench
  name: '@local/harness-bench'
  config:
    resultsDir: 'D:\harness-bench\runs'
    weights:
      tokens: 0.25
      logging: 0.2
      calls: 0.2
      visualization: 0.1
      reproducibility: 0.15
      task: 0.1
    projectWeights:
      evidence: 0.45
      effectiveness: 0.55
    thresholds:
      cacheHitRate: 0.3
      contextPressure: 0.85
      tokensPerToolCall: 20000
      attributionCoverage: 0.8
    prices:
      deepseek-flash: { input: 0.28, cacheRead: 0.028, cacheWrite: 0.28, output: 0.42 }
    harnessUi:
      dsh: { usagePanel: true, toolCards: true, diffView: true, timeline: true, contextMeter: true, compactionView: true }
    taxonomy:
      toolOwners:
        office_render: dsh-tool-office
```

Các khóa khác: `dataDir` (mặc định là thư mục bundle), `routePath` (mặc định `/harness-bench/api`), `maxSourceBytes`, `maxToolCalls`, `sessionsDir`, và `live` (`enabled` true, `maxEvents` 20000, `saveOnDispose` false, `repeatCallAlert` 3, `errorStreakAlert` 3).

`prices` chỉ để ước tính chi phí, không phải hóa đơn.

## Giới hạn đã biết

- Không tự chạy task trong harness khác; cần người/CI chạy và xuất log.
- Chế độ Project chỉ đọc artifact trong repo; không chứng minh nhân quả. Điểm Effectiveness là proxy từ wiring (CI/hook/script), không phải đo lỗi giảm bao nhiêu %.
- Bỏ qua `node_modules`, `.git`, build/output; dừng ở 60.000 file (có cờ truncated) nên monorepo cực lớn có thể thiếu artifact ở tầng sâu.
- Không đọc được UI thật; chiều trực quan của chế độ Run là khai báo + suy luận từ log.
- Adapter Claude Code mới kiểm bằng fixture.
- Không có endpoint ghi: panel chỉ đọc, mọi lần lưu run do agent tool (hoặc `live.saveOnDispose`) thực hiện.
- Live chỉ thấy các phiên trong tiến trình DSH đang nạp plugin; harness khác vẫn đo bằng file log (chế độ Run).
- Route JSON `/harness-bench/api/*` chỉ đọc và không xác thực; nó phục vụ trên loopback của GUI, nên chỉ dùng trên máy tin cậy và đừng bind GUI ra mạng ngoài nếu log chứa đường dẫn nhạy cảm.
- `task.prompt` chỉ chấm được khi adapter chứng thực được prompt (hiện là `n/a`).
