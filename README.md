# Harness Bench — workspace

Plugin DSH để **đo agent harness ngay lúc đang chạy** (chế độ chính) và benchmark harness ở góc nhìn vận hành: quản lý & sử dụng token, log ghi ra sao, trực quan hóa những gì, và đã gọi tool / skill / plugin / MCP / subagent nào.

Trong lúc một phiên DSH chạy, plugin theo dõi từng event đã commit: token, cache, context, tool/skill/MCP/subagent đã gọi, lỗi, và bật cảnh báo ngay khi vượt ngưỡng. Cuối mỗi lượt, nó chấm lại bảng điểm 6 chiều cho phiên đó. Panel dưới ô soạn tin cập nhật trực tiếp qua projection seam của DSH.

Ngoài ra nó chấm được log đã lưu (kể cả của harness khác) và, ở chế độ phụ, **một dự án đã làm xong** theo đúng hai câu hỏi:

- **Harness Evidence** — Rules, Skills, Agents, Hooks, Workflows, Context: nhóm có thực sự xây dựng harness không?
- **Harness Effectiveness** — Consistency, Error prevention, Repeatability, Automation: harness có thực sự giúp cải thiện quá trình phát triển không?

Plugin nằm ở [`packages/harness-bench`](packages/harness-bench), là một bundle DSH cài được ngay (Host tools + Web panel).

## Vì sao thiết kế như vậy

Hai benchmark tham chiếu:

- **Tencent WorkBuddy-Bench** ([arXiv:2607.20911](https://arxiv.org/abs/2607.20911), [project](https://workbuddybench.com/), [code](https://github.com/Tencent/workbuddy-bench), [dataset](https://huggingface.co/datasets/tencent/workbuddy-bench)) — 4 subset Code/Web/Office/Security, mỗi task là một **task directory** tự chứa (prompt, workspace, env, test, reference), chạy trên **nhiều harness** với cùng protocol, và vì mỗi subset dùng thang điểm khác nhau nên **không báo điểm trung bình toàn bộ**. Điểm mấu trọng: benchmark harness chứ không chỉ model.
- **JobBench** ([arXiv:2605.26329](https://arxiv.org/abs/2605.26329), [leaderboard](https://benchlm.ai/benchmarks/jobbench)) — 130 task nghề nghiệp, workspace nhiều file lẫn lộn, chấm bằng **chuỗi rubric fact-anchored** (~35.6 tiêu chí nhị phân/task); rubric chỉ được tính khi toàn chuỗi node đạt.

Harness Bench lấy các ý đó: **task directory**, **chạy harness trên task trong workspace riêng rồi kiểm bằng test của task** (`verify`, qua `harness_bench_run`), **không lấy trung bình qua các task khác nhau**, và **chain rule** cho rubric (verify fail ⇒ chiều Task = 0). Khác ở chỗ ngoài việc hoàn thành task, nó còn đo *cách harness vận hành*: token, log, call, trực quan. Chưa có: sandbox Docker, task chống nhiễm dữ liệu, chuỗi tiêu chí kiểu JobBench bám vào nội dung sản phẩm.

## Cấu trúc

```
packages/harness-bench/
  index.js                 Host: tools + live monitor + projection + route JSON
  client.js                Web: pill + panel dưới composer, tab biểu đồ ở panel phải
  cordis.patch.yml         Loader row
  src/
    engine.js              scan / scoreRecords → normalize → score → store → serve
    live/fold.js           projection unit `harnessBench` (fold thuần, cảnh báo ngưỡng)
    live/monitor.js        nghe session/* và chấm lại ở mỗi turn/end
    live/timeline.js       timeline lưu kèm mỗi scorecard (cùng số liệu với biểu đồ live)
    config.js              defaults + merge
    dataset.js             đọc suite/task directory
    session-file.js        đọc .jsonl[.zstd] nhiều frame
    run.js                 mô hình ProbeRun chuẩn
    adapters/              dsh | claude-code | generic
    metrics/               task | tokens | logging | calls | visualization | reproducibility
    project/               walk | evidence | integrity | history | effectiveness | audit (chế độ dự án)
    rubric.js              gộp điểm + chain rule
    store.js               runs/index.json + latest.json
    report.js              Markdown
    runner.js              chạy task: workspace tạm → dsh headless → verify → chấm
    tools.js               7 tool cho agent
  suites/core/             3 task mẫu
  fixtures/                log mẫu để test/ tham chiếu
  bin/run-task.mjs         chạy task ngoài DSH (CLI)
  test/run.mjs             test engine (không cần DSH)
  test/fake-dsh.mjs        DSH headless giả lập cho test runner
  docs/DETAIL.md           tài liệu hiển thị trong trang plugin
```

## Cài từ GitHub

Trong DSH Desktop, mở **Plugins → Add plugin** và nhập đúng URL repo vào ô **Package / plugin**:

```
https://github.com/Learning-Harness/harness-bench
```

Repo root khai báo bundle DSH và dùng các entrypoint tương đối, nên người cài chỉ cần URL repo; không phải chọn thư mục con hay sửa đường dẫn theo máy. Để **Registry** ở mặc định (npmjs); URL GitHub điền vào ô **Package / plugin**, không phải ô Registry.

Cài bằng CLI vào profile Desktop:

```powershell
dsh plugin --profile desktop add "https://github.com/Learning-Harness/harness-bench"
```

Nếu gặp `ERR_PNPM_FETCH_404` với URL dạng `https://github.com/Learning-Harness/harness-bench/@deepseek-ai%2F...`, nguyên nhân là ô **Registry** trong hộp cài plugin đang trỏ tới repo GitHub. Sửa ngay trên máy cài: đặt **Registry** thành `https://registry.npmjs.org/`, còn ô **Package / plugin** giữ nguyên URL repo GitHub ở trên, rồi cài lại. `No authorization header was set` trong trường hợp này không chứng minh thiếu quyền; pnpm đang tìm package npm trên nhầm host. Registry là cấu hình của DSH/pnpm trên từng máy, không do repo Harness Bench thiết lập; thay đổi trong repo không thể tự sửa Registry của người cài.

Sau khi cài (hoặc reload plugin sau khi cập nhật), panel **Harness Bench** xuất hiện dưới ô soạn tin, có khối **Trực tiếp · phiên này** cập nhật theo từng event của phiên đang mở.

## Dùng

```
harness_bench_run         task="03-multi-step-edit"             # chạy task trên DSH headless + verify + chấm
harness_bench_live                                              # bảng điểm live của các phiên đang chạy
harness_bench_scan        source="live"                         # lưu phiên đang chạy thành một run
harness_bench_scan        source="latest"                       # session DSH mới nhất trên đĩa
harness_bench_scan        source="C:\path\session.v4.jsonl.zstd"
harness_bench_scan        source="C:\path\transcript.jsonl" adapter="claude-code"
harness_bench_scan        source="latest" suite="core" task="01-token-heavy-read"
harness_bench_project     path="D:\path\to\finished-project"    # audit dự án đã xong
harness_bench_report      runId="…"
harness_bench_harnesses                                         # xếp hạng các bộ harness (bộ plugin)
harness_bench_leaderboard
harness_bench_list_suites
```

Kết quả lưu ở `~/.dsh/harness-bench/runs/` (đổi bằng `resultsDir`):

```
runs/<runId>/run.json        ProbeRun chuẩn hóa
runs/<runId>/scorecard.json  điểm + từng check + bằng chứng
runs/<runId>/report.md       báo cáo Markdown
runs/index.json              lịch sử
runs/latest.json             run mới nhất (panel đọc file này qua route)
```

## Điểm số

Chế độ **Live** và **Run** dùng chung pipeline và tách ba phần, theo [Harness-Bench](https://arxiv.org/abs/2605.27922):

- **Điểm task Q** chỉ có khi task được chạy bằng runner: `Q = g · Σ w·x` trên 3–8 case của task, mỗi case chỉ được tính khi mọi check pass, gate an toàn fail thì Q = 0. Chạy lặp hoặc leaderboard báo thêm Mean Q, R0.8 và R1 kèm khoảng tin cậy bootstrap 95%.
- **Số liệu phiên** (lượt lỗi, tool lỗi, token mới, cache hit, context đỉnh, chi phí) là số thô. Phiên chat thường **không được chấm điểm**, chỉ có số liệu.
- **Plugin**: plugin, skill, MCP nào được dùng, gọi bao nhiêu lần, lỗi bao nhiêu, kết quả trả về tốn bao nhiêu token, plugin nào cài mà không dùng, và bao nhiêu % lần gọi tool là của plugin.
- **Điểm harness**: chấm bộ harness (DSH + plugin), không chấm nội dung công việc. Ba phần: **dùng plugin** (plugin cài có được gọi không, bao nhiêu % lần gọi đi qua plugin), **ổn định** (lỗi plugin, lỗi tool, lượt xong; lỗi do hết quota, xác thực, mạng không tính), **hiệu quả** (cache hit, gọi lặp, chuỗi lỗi). Có cho từng phiên (≥ 5 tool call) và gộp theo bộ plugin ở tab **Các harness** / `harness_bench_harnesses`, xếp hạng khi đủ 3 phiên.
- **Năng lực harness**: checklist về những gì log ghi lại, kiểm giá trị chứ không chỉ kiểm có trường (tokens 30%, logging 30%, calls 25%, reproducibility 15%; visualization chỉ là khai báo nên hiện ra nhưng không tính điểm; check bắt buộc fail thì chiều đó bằng 0). Phần này dùng để so harness, không để chấm phiên. Log DSH v4 hiện được 81,7: chưa ghi token suy luận, chi phí thực, token theo tool call, tool thuộc plugin nào, phiên bản DSH.

Chi tiết nằm ở [`docs/DETAIL.md`](packages/harness-bench/docs/DETAIL.md).

### Đánh giá bộ harness của một nhóm

Với DSH, một bộ harness là một **profile** (tập plugin + cấu hình). Hai cách xem:

1. **Dùng profile của nhóm để làm việc bình thường**: mỗi phiên tự lưu khi đóng. Tab **Các harness** trên panel (hoặc `harness_bench_harnesses`) gộp các phiên theo bộ plugin và xếp hạng theo điểm harness. Mục **Plugin** trong từng phiên cho biết plugin nào được dùng, lỗi ra sao.
2. **So với DSH gốc trên cùng task**:

   ```
   node packages/harness-bench/bin/run-task.mjs 03-multi-step-edit --compare headless,team-a --config runner.json
   ```

   In bảng cạnh nhau: Q, đạt hay không, số lượt, tool lỗi, tỉ lệ plugin, token mới, chi phí, plugin đã dùng. Thêm `--repeat 3` nếu muốn lấy trung bình.

Chế độ **Project**: 2 trục, mặc định Evidence 45% / Effectiveness 55%. Evidence chấm 6 thành phần (Rules, Skills, Agents, Hooks, Workflows, Context); Evidence loại stub, bản sao, và rules/hook/CI trỏ tới script hoặc đường dẫn không tồn tại. Effectiveness chấm 5 nhóm (Consistency, Error prevention, Repeatability, Automation, Evolution từ lịch sử git) và chỉ cho điểm khi gate được CI hoặc hook **thực thi**. Đây là proxy kiểm toán được, không phải thí nghiệm có đối chứng.

### Tiêu chí từ benchmark bên ngoài

Plugin có catalog chỉ số task-outcome theo cách hiển thị một bảng tiêu chí chung, giữ tên và thang điểm gốc của evaluator: Terminal-Bench 2.1, SWE-bench Pro V2, WorkBuddy-Bench, JobBench và Harvey LAB. Đây là kết quả của hệ thống model + agent + harness chạy theo protocol benchmark, không phải phép đo trực tiếp chất lượng harness. Chúng có thể dùng để so harness khi cố định model, task, công cụ, ngân sách và evaluator; **không có điểm tổng giữa benchmark**. Mỗi metric kèm nguồn evaluator và độ phủ task.

Panel có nút **Chạy đánh giá** (và **Chạy thử** cho smoke scope). Một lần chạy đi qua: preflight (Docker, disk, network, credential presence, pinned runner/dataset) → chuẩn bị input còn thiếu → chạy official runner trong sandbox → official evaluator → chuẩn hóa kết quả vào bảng. Mỗi benchmark giữ manifest, revision dataset, job directory, log đã redact, task lỗi/chưa chấm và coverage riêng. Không có composite giữa các benchmark.

Trạng thái adapter hiện tại:

| Benchmark | Adapter | Trạng thái |
| --- | --- | --- |
| Terminal-Bench 2.1 | Harbor + `DshAgent` (DSH cài trong container) | **ready**: chạy được khi Docker + model key + Harbor có mặt |
| SWE-bench Pro V2 | Harbor/Modal + locked patch replay | **preview**: đã có lệnh/parser, chưa có `LockedDshAgent` kiểm chứng |
| WorkBuddy-Bench | framework chính thức (Harbor) | **preview**: registry harness của upstream chưa có DSH |
| JobBench | Harbor route + judge xAI | **preview**: chưa kiểm chứng agent route + thiếu `JUDGE_API_KEY` |
| Harvey LAB | lab-core judge, output-import | **preview**: lab-core chạy agent loop riêng; chưa có output-import |

Một benchmark `preview` chỉ chạy khi bật `preview=true`; nếu route chưa xác minh, nó ghi `blocked` kèm lý do, không tạo điểm. Kết quả thiếu task/metric luôn hiện `unscored`/`blocked`; không đổi thành 0 và không gọi scope mẫu là full benchmark. `harness_bench_run` vẫn là suite nội bộ của plugin và Q của nó **không** phải điểm benchmark bên ngoài.

Cấu hình tối thiểu cho một lần chạy:

```yaml
- id: harness-bench
  name: '@local/harness-bench'
  config:
    benchmark:
      model: deepseek/deepseek-flash   # model mà DSH trong container dùng
      # preview: true                  # chỉ bật khi đã xác minh route preview
```

Cần `DEEPSEEK_API_KEY` trong môi trường của tiến trình DSH; key không bao giờ được ghi vào log/manifest. Với SWE-bench Pro V2 còn cần `MODAL_TOKEN_ID`/`MODAL_TOKEN_SECRET`; JobBench cần `JUDGE_API_KEY`; Harvey LAB cần key của hai judge. Xem [DETAIL](packages/harness-bench/docs/DETAIL.md#one-click-benchmark-runs) để biết contract đầy đủ.

`harness_bench_benchmark_criteria` trả mapping, `harness_bench_benchmark_preflight` kiểm tra máy, `harness_bench_benchmark_run` bắt đầu/theo dõi/huỷ một lần chạy, và `harness_bench_benchmark_import` nhập JSON đã chuẩn hóa từ runner bên ngoài. Importer vẫn là đường dự phòng cho kết quả official có sẵn; nó không tự chạy benchmark.

Leaderboard tách riêng hai chế độ; chế độ Run chỉ gộp các run **cùng task**, không lấy trung bình qua task khác nhau, giống lý do WorkBuddy-Bench không báo điểm trung bình toàn bộ khi mỗi subset dùng thang điểm riêng.

## Kiểm thử

```
node packages/harness-bench/test/run.mjs
```

Test dựng một log DSH nhiều zstd frame, một transcript Claude Code và một file JSONL chung, rồi kiểm adapter, token, quy kết skill/MCP, task checklist, report và leaderboard. Phần live kiểm fold projection (đếm, giữ nguyên reference, cảnh báo loop/lỗi liên tiếp/context) và monitor với một context dạng Cordis (seed phiên có sẵn, chấm lại ở turn/end, `source="live"`, `saveOnDispose`). Phần project có fixture đối kháng và hai repo git dựng theo từng commit (dùng harness từ đầu so với gắn vào cuối).

## Mở rộng

- **Thêm harness:** một file trong `src/adapters/` + một dòng trong registry.
- **Thêm chiều điểm:** một module `{ id, label, evaluate(run, ctx) }` trong `src/metrics/` + đăng ký ở `metrics/index.js`; đặt trọng số trong config.
- **Thêm task:** thêm thư mục `suites/core/tasks/<id>/task.json` (+ `workspace/` nếu cần).
- **Quy kết plugin/MCP:** sửa `taxonomy.rules` hoặc `taxonomy.toolOwners` trong config, không sửa code.

## Trạng thái đã kiểm

- `npm test` (Node 24) pass: dựng log DSH nhiều zstd frame, transcript Claude Code và JSONL chung; kiểm adapter, token, quy kết skill/MCP, task checklist, report, leaderboard.
- Bundle đã cài vào profile `desktop` dưới dạng link tới thư mục này (`include:harness-bench`, `fiberPhase: active`).
- Bốn tool chạy được trong phiên: `harness_bench_list_suites`, `harness_bench_scan` (quét chính session này), `harness_bench_report`, `harness_bench_leaderboard`.
- Route `GET /harness-bench/api/latest` trả 200 JSON (12.6 KB) từ GUI đang chạy; slot `conversation.composer.dock` có entry `harness-bench` order 30, active.
- Runner đã chạy với DSH thật (launcher từ mã nguồn `D:_OJTdeepseek-harness`): DSH khởi động, tạo session, runner tìm được log, chạy verify và chấm điểm. Agent chưa làm được việc vì profile `headless` chưa có API key (`MISSING_CREDENTIAL`).
- **Chưa kiểm trên DSH thật:** phần live (monitor, projection `harnessBench`, route `/live`, panel live). Tiến trình DSH đang chạy vẫn giữ bản plugin cũ (`/harness-bench/api/live` trả 404) cho tới khi plugin được reload.
- Biểu đồ đã render bằng React 18 thật (từ repo DSH) qua một ModuleLoader giả, chụp bằng Edge headless ở cả chế độ sáng và tối.
- **Chưa kiểm:** panel và tab biểu đồ bên trong DSH đang chạy (cần reload plugin).
- Adapter Claude Code mới kiểm bằng fixture, chưa chạy trên cài đặt Claude Code thật.
