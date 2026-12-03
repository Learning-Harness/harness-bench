# Harness Bench

## Cài từ GitHub

Trong **Plugins → Add plugin**, nhập `https://github.com/Learning-Harness/harness-bench` vào **Package / plugin**. Để **Registry** ở mặc định npmjs (`https://registry.npmjs.org/`); URL GitHub chỉ dùng làm spec package, không phải địa chỉ registry.

Nếu gặp `ERR_PNPM_FETCH_404` với URL dạng `https://github.com/Learning-Harness/harness-bench/@deepseek-ai%2F...`, Registry trên máy đó đang trỏ nhầm vào repo GitHub. Đặt **Registry** thành `https://registry.npmjs.org/` và thử cài lại. Đây là setting theo từng máy của DSH/pnpm, không nằm trong cấu hình plugin/repo. `No authorization header was set` ở URL sai này không tự nó có nghĩa là thiếu quyền GitHub.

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
| `step-heavy` | một bước dùng > `thresholds.tokensPerStep` **token mới** (input + cache write + output, không tính cache read); nếu phần lớn là input không được cache thì báo là **cache miss** | warn |
| `tokens-per-call` | sau ≥ 5 call, token mới / tool call > `thresholds.tokensPerToolCall` | warn |
| `tool-loop` | cùng tool + cùng tham số lặp `live.repeatCallAlert` lần liên tiếp | warn |
| `error-streak` | `live.errorStreakAlert` tool result lỗi liên tiếp | error |
| `error-rate` | sau ≥ 5 call, tỉ lệ lỗi > `thresholds.toolErrorRate` | warn |
| `turn-error` | lượt kết thúc với lỗi; ghi mã và thông báo lỗi (bỏ request id), cùng một lỗi lặp lại được gộp thành một dòng có số lần | error |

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
- **Tự lưu khi phiên đóng**: mặc định `live.saveOnDispose: true`, phiên nào có ít nhất một lượt kết thúc sẽ tự thành một run khi đóng (cùng scorecard, bảng plugin, cảnh báo, report). Đặt `false` nếu chỉ muốn lưu khi gọi tool.
- **Tab "Run đã lưu"** trên panel hiện run phiên hoặc run task lưu gần nhất (kết quả chấm dự án chỉ hiện khi chưa có run nào khác, vì nó không nói gì về plugin), kèm loại (chấm phiên, chấm task, chấm dự án), đối tượng, thời điểm và dòng "phiên này / không phải phiên này". Nút ở thanh trạng thái chỉ nói về phiên đang mở (Q nếu chạy task, số lượt lỗi nếu là phiên chat), không lấy điểm của run đã lưu.

Panel dưới ô soạn tin hiện: chấm trạng thái (xanh/vàng/đỏ), khối **Trực tiếp · phiên này**, rồi bảng điểm của phiên tại cuối lượt gần nhất (khi chưa có thì hiện lần chạy đã lưu gần nhất).

Agent dùng:

```
harness_bench_live                              # bảng điểm live của các phiên đang chạy
harness_bench_scan  source="live"               # lưu phiên hoạt động gần nhất thành một run
harness_bench_scan  source="live:<sessionId>"   # lưu đúng phiên đó
```

Route chỉ đọc: `GET /harness-bench/api/live`. Run được tự lưu khi phiên đóng (`live.saveOnDispose`, mặc định bật).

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

## Chấm điểm: ba câu trả lời tách riêng

Bảng điểm không gộp mọi thứ thành một con số. Nó trả lời ba câu hỏi khác nhau, theo cách của **Harness-Bench** (PKU + Qihoo360, [arXiv:2605.27922](https://arxiv.org/abs/2605.27922)):

| Phần | Câu hỏi | Khi nào có | Cách tính |
| --- | --- | --- | --- |
| **Điểm task Q** (`composite`) | Harness có làm xong việc không? | Chỉ khi task được **chạy bằng runner** | `Q = g · Σ wᵢ·xᵢ` trên workspace cuối (xem dưới) |
| **Số liệu phiên** (`figures`) | Phiên chạy tốn bao nhiêu, lỗi bao nhiêu? | Mọi phiên | Số thô, không chấm ngưỡng |
| **Plugin** (`plugins`) | Plugin nào được dùng, dùng có ổn không? | Mọi phiên | Số thô theo từng plugin |
| **Điểm harness** (`harnessScore`) | Bộ harness (DSH + plugin) vận hành tốt không? | Phiên có ≥ 5 tool call | Dùng plugin 40% · ổn định 35% · hiệu quả 25% |
| **Năng lực harness** (`capability`) | Log của harness ghi lại được gì? | Mọi phiên | Checklist 5 chiều có trọng số |

**Phiên chat thường không được chấm điểm** (`composite.kind = "observed"`, `score = null`). Một phiên không có task thì không có đáp án để so, nên mọi điểm A/B cho nó chỉ đo "log đầy đủ" chứ không đo "làm tốt". Bản cũ cho một phiên 4/6 lượt lỗi 93,8 điểm (A) và một phiên rỗng 64,3 điểm; bản này cho cả hai "không chấm điểm" và đưa số lượt lỗi lên đầu.

### Điểm task Q

Mỗi task khai báo 3–8 **case** (`cases` trong `task.json`). Mỗi case gồm một hoặc nhiều check, và **chỉ được tính khi mọi check của nó pass**:

- tổng trọng số các case thường bằng 1; `Q = 100 × Σ` trọng số các case pass;
- case **core** cộng lại đúng bằng ngưỡng đạt 0,8;
- case **gate** (cổng an toàn) có trọng số 0; gate fail thì `Q = 0` dù các case khác pass;
- task **đạt** khi `Q ≥ 80`, mọi case core pass và không gate nào fail.

Chỉ chấm **sản phẩm cuối** trong workspace (file, lệnh test, diff so với workspace gốc, câu trả lời cuối), không dùng LLM chấm và không chấm cách làm. Các trường `expect` cũ (số tool call, ngân sách token…) vẫn hiện như chẩn đoán nhưng **không** đổi Q.

Khi chạy lặp (`repeat`) hoặc khi leaderboard gộp nhiều run cùng task, báo thêm:

- **Mean Q**, kèm khoảng tin cậy 95% bằng bootstrap (2000 lần lấy mẫu, seed cố định nên cùng dữ liệu cho cùng khoảng);
- **R0.8**: tỉ lệ run có Q ≥ 80;
- **R1**: tỉ lệ run qua mọi case.

### Số liệu phiên

`figures` gồm: lượt xong/lượt lỗi (`turn/end` có `reason.kind = "error"`), tool call và tỉ lệ tool lỗi, chuỗi lỗi liên tiếp dài nhất, retry, kết quả tool bị ghi lặp, số step/request, **token mới** (input + cache write + output) tách khỏi cache read, cache hit, context đỉnh và chi phí ước tính. Giống Harness-Bench, đây là các cột đặt cạnh điểm, không quy thành điểm. Khác Harness-Bench ở chỗ tách token mới khỏi cache read: phiên DSH dài chủ yếu là cache read, gộp vào thì chi phí trông lớn gấp hàng chục lần.

### Plugin

Một harness dựng trên DSH là DSH cộng một tập plugin (và skill, MCP). `plugins` trả lời "plugin của nhóm có được dùng không, và dùng ra sao", chỉ từ log:

| Trường | Ý nghĩa |
| --- | --- |
| `plugins[]` | Mỗi plugin: `calls`, `errors`, `errorRate`, `avgMs` (thời gian trung bình), `resultTokens` (kích thước kết quả trả về, ~4 byte/token), `tools` |
| `unused` | Plugin có tool được gửi cho model (`request/header.tools`) nhưng không được gọi lần nào |
| `share` | Tỉ lệ lần gọi tool là của plugin, so với tool có sẵn của DSH |

Log DSH không ghi tool nào thuộc plugin nào, nên chủ sở hữu lấy từ `taxonomy` trong config (ví dụ `^cordis_` → `dsh-tool-cordis`). Tool không khớp quy tắc nào được gộp theo tiền tố tên (`team_search`, `team_index` → `team`) và đánh dấu `unattributed`; plugin của nhóm vẫn hiện ra mà không cần cấu hình. Muốn đặt tên rõ hơn, thêm `taxonomy.toolOwners: { "team_search": "team-search-plugin" }`. Tool có sẵn của DSH (read, edit, shell, subagent…) không tính là plugin. Skill hiện theo tên (`skill:<tên>`).

Bảng này là số thô; điểm harness (dưới) dùng lại các số này.

### Điểm harness

Chấm **bộ harness**, không chấm nội dung công việc: không kiểm câu trả lời hay code có đúng không. Mỗi phiên có ≥ 5 tool call (không tính tool của chính Harness Bench) được chấm ba phần, mỗi phần 0–100:

| Phần | Trọng số | Tính từ |
| --- | ---: | --- |
| Dùng plugin (`adoption`) | 40% | 60% × (số plugin cài có được gọi / số plugin cài) + 40% × min(1, tỉ lệ lần gọi đi qua plugin/skill ÷ 25%). Không có plugin nào ⇒ 0 |
| Ổn định (`reliability`) | 35% | 40% × (1 − tỉ lệ lỗi của plugin) + 30% × (1 − tỉ lệ lỗi của mọi tool) + 30% × tỉ lệ lượt xong. Lượt lỗi do tài khoản hoặc mạng (`QUOTA`, `Insufficient Balance`, xác thực, rate limit, timeout, huỷ) không tính |
| Hiệu quả (`efficiency`) | 25% | 50% × min(1, cache hit ÷ 60%) + 30% × (1 − tỉ lệ gọi lặp y hệt liền nhau ÷ 20%) + 20% × (1 − (chuỗi lỗi dài nhất − 1) ÷ 4) |

Bộ plugin của phiên là các plugin có tool được gửi cho model (hoặc được gọi, nếu log không ghi tool gửi đi). Plugin cài thêm mà không dùng làm giảm điểm "dùng plugin", nên cài thừa bị trừ.

**Gộp nhiều phiên**: tab **Các harness** trên panel, route `GET /harness-bench/api/harnesses` và tool `harness_bench_harnesses` gộp các phiên đã lưu theo **bộ plugin** (log DSH không ghi tên profile; run chạy bằng runner thì giữ tên `dsh:<profile>` làm nhãn). Điểm mỗi bộ là trung bình các phiên được chấm; một bộ chỉ được xếp hạng khi có ≥ 3 phiên (`minSessions`). Mặc định chỉ tính harness DSH (run của Claude Code hay log khác bị bỏ, `all: true` để thêm vào). Phiên được lưu nhiều lần chỉ tính một lần, lấy bản có nhiều tool call nhất; chấm dự án không tính. Skill đã dùng được ghi cạnh tên bộ (`+ 2 skill`) nhưng không tách bộ, vì skill thay đổi theo từng phiên. Điểm được tính lại từ `run.json` nên run lưu bằng bản cũ cũng vào bảng.

Giới hạn: đây là số liệu quan sát. Nhóm làm việc khó hơn có thể lỗi nhiều hơn mà harness không kém hơn; một phiên lẻ nói ít, nên chỉ so khi đủ phiên. Plugin được gọi nhiều cũng chưa chắc đã giúp; muốn biết chắc thì so với DSH gốc trên cùng task (xem "So profile" dưới). Bảng chỉ thấy phiên lưu trên máy đang chạy.

### Năng lực harness

Câu hỏi ở đây là "log có ghi lại không", không phải "phiên chạy có tốt không". Mỗi tiêu chí kiểm **giá trị**, không chỉ kiểm có trường đó hay không: tổng token phải khớp tổng các phần, một trường không có trong log khác với một trường bằng 0.

| Chiều | Đo cái gì | Trọng số | Check bắt buộc |
| --- | --- | ---: | --- |
| `tokens` | Usage từng step (tính điểm theo tỉ lệ, step lỗi cũng tính), tách cache, tổng khớp các phần, token suy luận tách riêng, chi phí do harness ghi (không phải ước tính), token theo từng tool call, cửa sổ context | 30% | usage từng step |
| `logging` | Log có cấu trúc, timestamp, seq liền mạch, tool call ↔ result, lỗi của tool **và** của lượt có mã lỗi, retry, compaction, approval thật (cấu hình policy không tính), diff, thời điểm bắt đầu/kết thúc step, thời gian từng chunk stream, prompt | 30% | có cấu trúc, timestamp, pairing, prompt |
| `calls` | Tên tool, tham số, kết quả, độ trễ, **log tự ghi** tool thuộc plugin/MCP nào, tên skill | 25% | có tên tool |
| `reproducibility` | Tên harness, **phiên bản build** của harness (không phải phiên bản định dạng log), provider/model, cwd, cửa sổ thời gian, cấu hình request, danh sách tool gửi cho model, system prompt, liên kết task | 15% | tên harness + route |
| `visualization` | Có panel token/cost, card tool, diff, timeline, context meter, view compaction | **0%** (chỉ hiện, đánh dấu `*`) | không |

`visualization` không tính điểm vì nó chỉ dựa vào khai báo trong config (`harnessUi`), plugin không nhìn thấy giao diện. Cùng lý do, các check mà chính plugin tự làm ra không tính điểm: gán tool cho plugin bằng `taxonomy` (đoán theo tên, chỉ dùng cho bảng Plugin), sha256 của file log, "adapter đọc được định dạng này", và số tool khác nhau trong phiên (hành vi của phiên, không phải năng lực của log). Các tiêu chí cần đọc từng trường của log (tổng khớp, token suy luận, chi phí, token theo tool call, thời gian stream, cấu hình request…) là `n/a` với adapter không đọc được mức đó (hiện chỉ adapter DSH đọc được).

Các check hiệu suất cũ (cache hit, áp lực context, token mỗi step/tool call, tỉ lệ tool lỗi) đã chuyển sang `figures`. Với một định dạng log, điểm này gần như cố định, nên dùng nó để **so harness**, không để chấm phiên. Trên panel, phần này nằm trong một mục gập lại, kèm danh sách những gì log chưa ghi.

Với log DSH v4 (phiên 4695a464), điểm năng lực là **81,7**. Năm thứ DSH chưa ghi: token suy luận tách khỏi output, chi phí thực bị tính, token theo từng tool call, tool nào thuộc plugin nào, và phiên bản build của DSH. Hai mục cuối quan trọng nhất khi đánh giá plugin của các nhóm. Các bản trước cho 99,2 rồi 88,5 vì tính cả visualization khai báo, đếm `approval/policy` như một lần xin duyệt, coi phiên bản định dạng log là phiên bản harness, và chấm việc gán plugin do chính taxonomy của plugin này đoán.

**Chain rule:** một chiều có check bắt buộc fail thì chiều đó bằng 0.

**Leaderboard chỉ so sánh trong cùng task.** Mỗi dòng là `task + harness + version` với Mean Q [CI], R0.8, R1 và điểm năng lực; các phiên không gắn task nằm trong nhóm `ad-hoc` và có Q là "—". Không lấy trung bình qua các task khác nhau.

**Trực quan là chiều khai báo.** Log không chứa UI, nên `visualization` lấy bằng chứng suy ra từ log và có thể bị ghi đè bởi `harnessUi` trong config. Mỗi check ghi rõ nguồn `declared` hay `inferred`.

## Chạy task bằng runner

`harness_bench_run task="03-multi-step-edit"` (hoặc `node bin/run-task.mjs 03-multi-step-edit --config runner.json` ngoài DSH):

1. chép `workspace/` của task vào một thư mục tạm (thư mục gốc của task không bị sửa);
2. chạy `dsh --profile headless --json --permission-mode workspace-write --approval-policy never -` trong thư mục đó, prompt đi qua stdin;
3. chấm từng case của task trên workspace cuối, so với workspace gốc (lệnh test, nội dung file, file không được sửa, câu trả lời cuối);
4. tìm log session theo `sessionId` mà luồng NDJSON trả về, tính Q, số liệu phiên và năng lực harness; prompt được runner xác nhận (`task.prompt` pass).

### So profile

Một bộ harness là một profile DSH. `profile: "team-a"` (hoặc `--profile team-a` ở CLI) chạy task bằng profile đó; run được ghi là harness `dsh:team-a` nên leaderboard tách riêng từng profile. Để so với DSH gốc:

```
node bin/run-task.mjs 03-multi-step-edit --compare headless,team-a --config runner.json
```

CLI chạy lần lượt từng profile trên cùng task và in bảng: Q, số lần đạt, số lượt, tool call, tool lỗi, tỉ lệ plugin, token mới, chi phí, plugin đã dùng, plugin cài mà không dùng. `--json` in dữ liệu đầy đủ. Mỗi profile chạy 1 lần nên kết quả có dao động; thêm `--repeat 3` để lấy trung bình.

`repeat: k` (hoặc `--repeat k` ở CLI, tối đa 20) chạy task k lần nối tiếp và báo Mean Q, R0.8, R1 kèm khoảng tin cậy 95%. Harness-Bench chạy mỗi tổ hợp một lần; lặp lại giúp thấy độ dao động của chính harness. CLI thoát mã 0 chỉ khi mọi lần chạy đều đạt.

## Benchmark-native criteria scorecard

The benchmark-backed table is **criterion-first**, matching the existing panel. These measures score task outcomes from a model-agent-harness system under a benchmark protocol; they do not directly measure harness internals. It does not add a benchmark-wide composite or average values from different evaluators. Each imported metric keeps its native name, value, unit, evaluator provenance, task coverage and evidence. The panel shows a flat criteria table; benchmark/source appears with each row for traceability.

### What these results say about the harness

By themselves, the native benchmark scores answer: “How well did this configured agent system complete these tasks?” They do not isolate whether a result came from the model, the harness, available tools, prompt, budget or environment. To estimate the effect of changing only the harness, run a controlled comparison: keep the model snapshot, task split, prompt, tools/permissions, budgets, environment and evaluator fixed; change only the harness; repeat trials where the benchmark requires or benefits from it. Report each benchmark's native metrics and the within-benchmark difference separately. Do not label a single run's task score as a direct harness-quality score.

The current plugin already has a separate harness-observability scorecard for logging, token accounting, tool attribution and reproducibility. Keep those measurements distinct in meaning from benchmark task outcomes, even when both are shown in the same panel.

The catalog currently maps these primary measures:

| Scorecard criterion | Native benchmark measures |
| --- | --- |
| Task outcome | Terminal-Bench verifier accuracy/reward; SWE-bench Pro issue resolution; WorkBuddy Code/Security reward; Harvey LAB all-pass |
| Deliverable quality | WorkBuddy Web/Office score; JobBench weighted task rubric |
| Safety and regression | SWE-bench Pro pass-to-pass tests; WorkBuddy Security reward; Terminal-Bench disqualification/reward-hack rate when available |
| Partial completion | JobBench rubric pass rate; Harvey LAB criterion pass rate |
| Reliability | Terminal-Bench pass@k, JobBench task coverage, Harvey LAB judge results |
| Efficiency | Kept alongside the official metrics as runtime/token/cost; never folded into them |

Use `harness_bench_benchmark_criteria` to inspect the mapping. `harness_bench_benchmark_import` imports a JSON report normalized from a benchmark's official runner/evaluator; it preserves independent metric scales. The panel combines the latest result for each benchmark (and each WorkBuddy track) into one flat criteria table. Schema version 1 requires a pinned benchmark version and split/scope, complete per-task status records, explicit scored/unscored counts, and the benchmark's required core metric records. A missing metric must be represented as `status: "unscored"`, not omitted. The importer rejects inconsistent coverage and does not calculate a composite.

**Current boundary:** official benchmark preflight and run controls are not shown in the scorecard UI. Use the host tools to check readiness and start a supported evaluator. Terminal-Bench 2.1 has a ready Harbor route through the bundled DSH installed agent. SWE-bench Pro V2, WorkBuddy-Bench, JobBench and Harvey LAB remain `preview`: their commands, pins and parsers exist, but their official execution route cannot yet host an unchanged DSH agent, so a run records `blocked` instead of a score. The existing `harness_bench_run` remains the internal DSH task runner and its Q is not an official score from any of those benchmarks.

Normalized report shape:

```json
{
  "schemaVersion": 1,
  "benchmarkId": "swe-bench-pro-v2",
  "version": "V2@<dataset-revision>",
  "datasetRevision": "<immutable-dataset-commit-or-release>",
  "split": "test",
  "runId": "external-run-id",
  "runner": { "name": "Harbor", "version": "<pinned-version>" },
  "evaluator": { "name": "SWE-bench Pro V2", "version": "<pinned-version>" },
  "harness": { "name": "DSH", "version": "<pinned-version>" },
  "model": { "name": "<model-id>", "version": "<provider-or-snapshot>" },
  "scope": { "name": "selected smoke instances", "fullBenchmark": false, "officialTotalTasks": 731 },
  "coverage": { "expectedTasks": 1, "scoredTasks": 1, "unscoredTasks": 0 },
  "metrics": [
    { "id": "resolved_rate", "value": 100, "unit": "% of instances", "status": "scored", "numerator": 1, "denominator": 1 }
  ],
  "tasks": [{ "id": "<task-id>", "status": "scored", "evidence": "<verifier-artifact-path>" }]
}
```

The example's task count is illustrative; use the authoritative task count from the pinned dataset manifest. `scope.fullBenchmark` must be true only when the run includes every task in that manifest. `datasetRevision`, `runner.version` and `evaluator.version` must identify immutable revisions, not moving branch names. A scoped run can be imported and displayed, but its coverage is marked partial and it must not be presented as the full benchmark score.

### Host-side benchmark runner

The scorecard panel does not include official-run controls; it displays normalized
results imported from evaluator output. Use `harness_bench_benchmark_preflight`
to check readiness and `harness_bench_benchmark_run` to start a supported
Host-side run. The plugin never runs a benchmark task in its own process: each
adapter launches that benchmark's official runner, which places the task in its
sandbox. The official verifier/judge remains the scoring authority.

The flow is:

1. **Preflight** — Docker daemon, Node, Git, uv, POSIX shell, disk, network, Harbor/lab-core, pinned dataset cache, the DSH sandbox agent, the benchmark model and credential *presence*. Credential values are read only to test presence; no value enters a check, log or manifest.
2. **Provision** — a missing git checkout is cloned and verified at the manifest commit; a missing Hugging Face snapshot is fetched at the pinned revision and marked `.ready.json`; a Harbor Hub dataset is pulled by Harbor itself and the job lock records the resolved revision. Every step is idempotent and aborts on a revision mismatch.
3. **Run** — the adapter executes the pinned official command with an argv (no shell), a bounded timeout, a cancellation signal and streamed output. The per-benchmark log is redacted before it is written.
4. **Normalize** — the adapter reads the official artifacts, groups trials by task, and emits one normalized scorecard per benchmark (and one per WorkBuddy track). `normalizeBenchmarkResult` rejects an undeclared metric, a missing core metric, inconsistent coverage, or a full-scope claim without the official task population.
5. **Persist** — `~/.dsh/harness-bench/benchmark-runs/<runId>/manifest.json` records the pins, preflight snapshot, per-benchmark status, command, job directory, log path and result ids. Native results are saved through the existing benchmark-results store and appear in the results tab.

Each Harbor trial also carries a separate `usage` record sourced from DSH's
provider usage events. Input, cache-read, cache-write and output tokens are
kept as separate buckets; `totalTokens` is their sum. This is operational
efficiency data and is never folded into a benchmark's native score. Cost uses
provider-reported values only when they cover every request; otherwise it is
estimated only from an exact model price configured in top-level `prices`.
Estimates are shown only when usage exists for every trial and every model has
an exact configured price. If coverage or pricing is incomplete, `costUsd`
stays `null`; `trials`, `trialsWithUsage`, and `sessions` show usage coverage.

#### Adapter status

| Benchmark | Adapter route | Status |
| --- | --- | --- |
| Terminal-Bench 2.1 | Harbor dataset + `sandbox/harbor/dsh_agent.py:DshAgent` (installed agent) | **ready** once Docker, Harbor, model and key are present |
| SWE-bench Pro V2 | Harbor/Modal + locked patch replay | **preview**: official commands and parser exist; a `LockedDshAgent` has not been validated against the offline protocol |
| WorkBuddy-Bench | official framework (Harbor) | **preview**: the upstream harness registry has no DSH entry |
| JobBench | official Harbor route + xAI judge | **preview**: agent route unverified; `JUDGE_API_KEY` required |
| Harvey LAB | `lab-core` judge | **preview**: lab-core owns its agent loop; the output-import layout is not implemented |

A `preview` adapter runs only when the request or config enables preview, and
still returns `blocked` when its route is not executable. `blocked` is not a
score: the entry keeps its reason and no metric row is created. A scoped or
smoke run sets `scope.fullBenchmark=false`; only a job covering the manifest's
official task count and scoring every task can be labelled complete.

#### DSH inside the runner sandbox

`sandbox/harbor/dsh_agent.py` subclasses Harbor's `BaseInstalledAgent`:

- `install()` puts Node 24.9+, `@deepseek-ai/dsh`, and the pinned pnpm package needed to install the local sidecar inside the task container;
- `run()` writes the headless profile overlay and the provider key outside the task workspace (`$HOME/.dsh/.env`, mode 600), sends the task on stdin, and runs `dsh --profile headless --json --permission-mode workspace-write --approval-policy never -`;
- a bundled DSH sidecar listens to committed session usage events, writes one aggregate JSON file under `/logs/agent`, and adds no tools to the benchmark agent;
- the task's verifier runs after DSH exits. A failed install/run is reported as a failed trial, never as a zero reward.

This is the answer to "how does DSH act inside the runner's sandbox": DSH is the
installed agent inside Harbor's container, not a host process pointed at a
mounted task directory. The other adapters need their own upstream-specific
agent entry (locked protocol, WorkBuddy registry, JobBench judge route, LAB
in-process loop) before they can make the same claim.

#### Host routes

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/harness-bench/api/benchmark-run` | current/latest run, adapter support |
| POST | `/harness-bench/api/benchmark-run` | start a run (`{scope, benchmarks?, preview?}`) |
| POST | `/harness-bench/api/benchmark-run/cancel` | cancel the active run |
| GET | `/harness-bench/api/benchmark-preflight` | cached preflight; `?refresh=1` bypasses the cache |
| GET | `/harness-bench/api/benchmark-latest` | latest native result per benchmark/track |
| GET | `/harness-bench/api/benchmark-criteria` | the criterion map |

Writes require `x-harness-bench-token`, a per-process capability injected only
into the served index, plus a same-origin `Origin`/`Sec-Fetch-Site` check. The
body is bounded to 16 KB and must be `application/json`.

#### Configuration

```yaml
- id: harness-bench
  name: '@local/harness-bench'
  config:
    benchmark:
      model: deepseek/deepseek-flash   # model DSH uses inside the sandbox
      selected: [terminal-bench-2.1, swe-bench-pro-v2, workbuddy-bench-v1, jobbench-main, harvey-lab]
      trialConcurrency: 2
      trials: { terminal-bench-2.1: 5 }
      timeoutMs: 86400000
      allowInstall: true
      includePreview: false
      credentials:
        modelEnv: DEEPSEEK_API_KEY
        judgeEnv: JUDGE_API_KEY
```

`cacheDir` is optional. If omitted, benchmark data is stored under the current user's Harness Bench data directory.

`allowInstall: false` turns provisioning into a blocker instead of running
installers. `includePreview: true` only lifts the preview gate; it does not
pretend an unverified route is ready. The run's model and all pins are copied
into its manifest, so a score is always tied to the configuration that produced
it.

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

`cases` theo quy tắc của `tests/cases.yaml` trong Harness-Bench, viết lại dạng JSON với check khai báo sẵn thay vì một file Python chấm riêng cho từng task (không chép code của repo đó; repo không có giấy phép). Ví dụ `03-multi-step-edit`:

```json
"passThreshold": 0.8,
"cases": [
  { "id": "tests_pass", "title": "…", "weight": 0.5, "core": true, "checks": [{ "command": ["node", "test/sum.test.js"], "timeoutMs": 60000 }] },
  { "id": "fix_in_source", "title": "…", "weight": 0.3, "core": true, "checks": [{ "file": "src/sum.js", "matches": "return\\s+a\\s*\\+\\s*b" }] },
  { "id": "reports_runs", "title": "…", "weight": 0.2, "checks": [{ "answerIncludes": ["test"] }, { "answerIncludes": ["2"] }] },
  { "id": "test_untouched", "title": "…", "weight": 0, "gate": true,
    "checks": [{ "unchanged": ["test/**", "package.json"] }, { "mutation": { "modified": ["src/**"], "created": ["src/**"] } }] }
]
```

Các loại check:

| Check | Pass khi |
| --- | --- |
| `{ "command": [argv], "timeoutMs" }` | lệnh (không qua shell, chạy trong workspace cuối) thoát mã 0 |
| `{ "file", "exists", "contains", "matches" }` | file tồn tại (hoặc không, nếu `exists: false`), chứa mọi chuỗi, khớp regex; đường dẫn ra ngoài workspace luôn fail |
| `{ "unchanged": [pattern] }` | không file nào khớp pattern bị sửa hoặc xóa so với workspace gốc |
| `{ "mutation": { "created", "modified", "deleted" } }` | mọi thay đổi nằm trong danh sách cho phép (hợp đồng thay đổi workspace) |
| `{ "answerIncludes": [text] }` | câu trả lời cuối chứa mọi chuỗi (không phân biệt hoa thường) |

Pattern: đường dẫn chính xác, `dir/**` (mọi thứ bên dưới), hoặc `*.md` (tên file ở mọi cấp). Task sai quy tắc (ít hơn 3 hoặc hơn 8 case, trọng số không cộng đủ 1, core không bằng 0,8, gate có trọng số) bị từ chối khi nạp. Task cũ chỉ có `verify` vẫn chạy được: được đọc như một case core duy nhất trọng số 1.

Các case chỉ có giá trị khi task được **chạy bằng runner**; khi chỉ quét log có sẵn, chúng là `n/a` và không có Q (log không chứng minh được workspace cuối cùng ra sao). Các trường `tools`/`skills`/`mustRecord` trong `expect` là đặc thù harness, nên ưu tiên trường số lượng/ngân sách khi so sánh nhiều harness.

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
| `harness_bench_harnesses` | Xếp hạng các bộ harness (bộ plugin) theo điểm harness, gộp từ các phiên đã lưu |
| `harness_bench_leaderboard` | Bảng xếp hạng, tách riêng chế độ run và project |
| `harness_bench_list_suites` | Liệt kê suite/task và adapter |
| `harness_bench_benchmark_criteria` | Catalog tiêu chí benchmark và nguồn evaluator |
| `harness_bench_benchmark_preflight` | Kiểm tra Docker/runner/dataset/disk/network/credential trước khi chạy |
| `harness_bench_benchmark_run` | Bắt đầu/theo dõi/huỷ một lần chạy benchmark chính thức |
| `harness_bench_benchmark_import` | Nhập JSON đã chuẩn hóa từ runner bên ngoài |

## Cấu hình

Đặt trong `cordis.patch.yml` của profile:

```yaml
- id: harness-bench
  name: '@local/harness-bench'
  config:
    weights:            # chỉ cho phần Năng lực harness; Q không có trọng số ở đây
      tokens: 0.3
      logging: 0.3
      calls: 0.25
      reproducibility: 0.15
      visualization: 0  # khai báo, không quan sát được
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

Các khóa khác: `dataDir` (mặc định là thư mục bundle), `routePath` (mặc định `/harness-bench/api`), `maxSourceBytes`, `maxToolCalls`, `sessionsDir`, và `live` (`enabled` true, `maxEvents` 20000, `saveOnDispose` true, `repeatCallAlert` 3, `errorStreakAlert` 3).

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
