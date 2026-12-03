# DSH sandbox agent for Harbor

`dsh_agent.py` is a Harbor **installed agent**. Harbor starts the task
container, this agent installs Node.js and `@deepseek-ai/dsh` inside it, runs
DSH on the task instruction, and then Harbor runs the task's official verifier
in the same container.

This is the integration boundary used by the plugin's `ready` adapter:

| Benchmark | Route |
| --- | --- |
| Terminal-Bench 2.1 | `harbor run -d terminal-bench/terminal-bench-2-1 -a dsh_agent:DshAgent ...` |
| SWE-bench Pro V2 | needs a `LockedDshAgent` that captures `model.patch` under the V2 offline protocol (not shipped) |
| JobBench | Harbor route can import this class, but the judge route is not yet verified |
| WorkBuddy-Bench | the upstream harness registry has no DSH entry |
| Harvey LAB | lab-core owns its agent loop; use an output-import adapter instead |

## Contract

- **Input**: Harbor passes the task instruction to `run()`. The task workspace
  is the process working directory unless `HB_TASK_WORKDIR` overrides it.
- **Runtime pin**: `HB_DSH_VERSION` (default `0.2.2-rc.5`), `HB_DSH_NODE`
  (default `24.11.0`), and the sidecar installer's pnpm `11.9.0` are pinned by
  the agent.
- **Model**: `HB_DSH_MODEL`, or the model Harbor parsed from `-m`. The agent
  writes `$HOME/.dsh/profiles/headless/cordis.patch.yml` with the
  `agent-default-model` row; only the `deepseek-official` provider (API-key
  route) is configured. Other providers need their own profile overlay.
- **Credential**: `DEEPSEEK_API_KEY` from the Harbor agent environment. It is
  written to `$HOME/.dsh/.env` with mode 600, outside the task workspace, and
  never echoed. A missing key makes DSH exit with `MISSING_CREDENTIAL`; the
  trial is failed, not scored.
- **Output**: DSH writes its normal session log and final answer inside the
  container; the task verifier decides the trial reward. A tool-free local DSH
  bundle records provider usage per session at
  `/logs/agent/harness-bench-usage.json`; Harbor copies the token totals and
  report metadata into that trial's result. It adds no model-facing tools and
  does not change the prompt or verifier.
- **Usage and cost**: input, cache-read, cache-write and output tokens remain
  separate in the benchmark result, with total tokens equal to their sum.
  Provider-reported cost is used only when present for every request;
  otherwise the adapter estimates cost only when usage covers every trial and
  each model has an exact entry in top-level `prices`. Unknown prices remain
  unavailable rather than using the generic wildcard rate. The result includes
  `trials`, `trialsWithUsage` and `sessions` so incomplete usage coverage is visible.
- **Network**: the task's own `task.toml` / Harbor policy applies. The agent
  does not add network access.

## What is verified, and what is not

Verified in this repository:

- the class imports the public `BaseInstalledAgent` surface and follows its
  `install` / `run` contract;
- the install script is pinned to Node 24 and DSH `0.2.2-rc.5`;
- the plugin's preflight checks that the file is shipped and that Docker,
  Harbor, the model and the credential are present.

Not verified here:

- a real Harbor job on a Linux Docker host (this workspace has no running
  Docker daemon and no provider key);
- Harbor's credential forwarding for a custom agent (the resolver may require
  the agent to declare `MODEL_CONNECTION`; the current class relies on
  `DEEPSEEK_API_KEY` being forwarded and documents that failure mode);
- the exact task working directory for every Harbor dataset (override with
  `HB_TASK_WORKDIR` if a task starts elsewhere).

A run that hits any of these gaps is recorded as `blocked` or `failed` with the
error, never as a zero score.
