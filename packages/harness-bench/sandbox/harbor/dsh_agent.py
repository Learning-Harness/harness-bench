"""Harbor installed agent that runs DeepSeek Harness inside the task container.

Harbor calls `install()` before the trial (network is available in the setup
phase) and `run()` in the agent phase with the task instruction. The task's own
verifier remains the scoring authority; this file only launches DSH.

Pin the runtime with the environment variables below (the plugin sets them):

  HB_DSH_VERSION   @deepseek-ai/dsh version, default 0.2.2-rc.5
  HB_DSH_NODE      Node.js version, default 24.11.0
  HB_DSH_MODEL     model id selected by the DSH host
  HB_DSH_PROVIDER_CONFIG base64 JSON containing the selected DSH provider config
  <provider apiKeyEnv> provider key, read from Harbor's agent environment

The key is kept in the agent process environment and is never written into the
task container filesystem. If Harbor does not forward the key, DSH exits with
MISSING_CREDENTIAL and the trial is recorded as failed, not scored.
"""

from __future__ import annotations

import base64
import json
import os
from pathlib import Path

from harbor.agents.installed.base import BaseInstalledAgent, with_prompt_template
from harbor.environments.base import BaseEnvironment
from harbor.models.agent.context import AgentContext

DSH_VERSION = os.environ.get("HB_DSH_VERSION", "0.2.2-rc.5")
NODE_VERSION = os.environ.get("HB_DSH_NODE", "24.11.0")
PNPM_VERSION = "11.9.0"


class DshAgent(BaseInstalledAgent):
    """Install Node.js + @deepseek-ai/dsh, then run one headless task."""

    @staticmethod
    def name() -> str:
        return "dsh"

    def version(self) -> str | None:
        return DSH_VERSION

    async def install(self, environment: BaseEnvironment) -> None:
        # Node 24.9+ is required by @deepseek-ai/dsh. Install into /usr/local so
        # the agent user (not only root) finds the binary.
        script = f"""
set -eu
need_node=1
if command -v node >/dev/null 2>&1; then
  if node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>24||(a===24&&b>=9)?0:1)'; then
    need_node=0
  fi
fi
if [ "$need_node" = "1" ]; then
  arch="$(uname -m)"
  case "$arch" in
    x86_64|amd64) node_arch="x64" ;;
    aarch64|arm64) node_arch="arm64" ;;
    *) echo "unsupported architecture: $arch" >&2; exit 1 ;;
  esac
  url="https://nodejs.org/dist/v{NODE_VERSION}/node-v{NODE_VERSION}-linux-${{node_arch}}.tar.xz"
  tmp="$(mktemp -d)"
  if command -v curl >/dev/null 2>&1; then curl -fsSL "$url" -o "$tmp/node.tar.xz";
  elif command -v wget >/dev/null 2>&1; then wget -q "$url" -O "$tmp/node.tar.xz";
  else echo "curl or wget is required to install Node.js" >&2; exit 1; fi
  tar -xJf "$tmp/node.tar.xz" -C /usr/local --strip-components=1
  rm -rf "$tmp"
fi
node --version
npm --version
npm install --global "@deepseek-ai/dsh@{DSH_VERSION}"
npm install --global "pnpm@{PNPM_VERSION}"
dsh --version
pnpm --version
"""
        await self.exec_as_root(environment, command=script)

        # Add the tiny local DSH bundle that records provider-reported token
        # buckets for this one session. It has no model-facing tools and writes
        # only an aggregate JSON file under Harbor's agent log directory.
        source = Path(__file__).parent / "dsh-usage-capture"
        files = {
            "package.json": source / "package.json",
            "cordis.patch.yml": source / "cordis.patch.yml",
            "index.js": source / "index.js",
        }
        target = "/tmp/hb-dsh-usage-capture"
        write_files = [f"mkdir -p '{target}'"]
        for name, source_file in files.items():
            payload = base64.b64encode(source_file.read_bytes()).decode("ascii")
            write_files.append(f"printf '%s' '{payload}' | base64 -d > '{target}/{name}'")
        write_files.extend(
            [
                f"dsh plugin --profile headless add 'file:{target}'",
                "dsh --profile headless --dump-config >/dev/null",
            ]
        )
        await self.exec_as_agent(environment, command="set -eu\n" + "\n".join(write_files))

    @with_prompt_template
    async def run(
        self,
        instruction: str,
        environment: BaseEnvironment,
        context: AgentContext,
    ) -> None:
        # Harbor passes the route chosen by the DSH host as agent environment.
        model = (os.environ.get("HB_DSH_MODEL") or getattr(self, "model_name", None) or "").strip()
        provider = (os.environ.get("HB_DSH_PROVIDER") or "deepseek-official").strip()
        provider_patch = os.environ.get("HB_DSH_PROVIDER_CONFIG", "")
        if provider_patch:
            try:
                route = json.loads(base64.b64decode(provider_patch, validate=True).decode("utf-8"))
                provider_config = route["providerConfig"]
                provider = route["provider"]
                model = route["model"]
                patch = [
                    {
                        "id": "llm-pi-ai",
                        "name": "@deepseek-ai/dsh-llm-pi-ai",
                        "config": {"providers": {provider: provider_config}},
                    },
                    {
                        "id": "agent-default-model",
                        "name": "@deepseek-ai/dsh-agent-default-model",
                        "config": {"provider": provider, "model": model},
                    },
                    {
                        "id": "harness-bench-usage-capture",
                        "config": {"outputFile": "/logs/agent/harness-bench-usage.json"},
                    },
                ]
                patch_yaml = json.dumps(patch, separators=(",", ":"))
            except (ValueError, KeyError, TypeError) as error:
                raise RuntimeError("invalid DSH provider route passed by Harness Bench") from error
        else:
            # Compatibility path for explicitly configured DeepSeek runs.
            model_line = f"    model: {shell_quote(model)}\n" if model else ""
            patch_yaml = f"""- id: agent-default-model
  config:
    provider: deepseek-official
{model_line}
- id: harness-bench-usage-capture
  config:
    outputFile: /logs/agent/harness-bench-usage.json
"""
        encoded = base64.b64encode(instruction.encode("utf-8")).decode("ascii")
        # Write the profile overlay and the credential file outside the task
        # workspace, then run DSH with the instruction on stdin.
        script = f"""
set -eu
mkdir -p "$HOME/.dsh/profiles/headless"
cat > "$HOME/.dsh/profiles/headless/cordis.patch.yml" <<'YAML'
{patch_yaml}
YAML
printf '%s' '{encoded}' | base64 -d > /tmp/hb-instruction.txt
cd "${{HB_TASK_WORKDIR:-$PWD}}"
set +e
if [ "${{HB_CAPTURE_PATCH:-0}}" = "1" ]; then
  timeout --signal=TERM --kill-after=30s 2900s dsh --profile headless --json --permission-mode workspace-write --approval-policy never - < /tmp/hb-instruction.txt
  dsh_status=$?
  mkdir -p /logs/agent
  git diff --binary > /logs/agent/model.patch
  exit "$dsh_status"
fi
exec dsh --profile headless --json --permission-mode workspace-write --approval-policy never - < /tmp/hb-instruction.txt
"""
        await self.exec_as_agent(environment, command=script)

    def populate_context_post_run(self, context: AgentContext) -> None:
        """Backfill Harbor's per-trial usage fields from the DSH capture file."""
        report_path = self.logs_dir / "harness-bench-usage.json"
        try:
            report = json.loads(report_path.read_text(encoding="utf-8"))
        except (OSError, UnicodeError, json.JSONDecodeError):
            return
        if report.get("schemaVersion") != 1 or report.get("source") != "dsh-provider-usage":
            return

        rows = report.get("models")
        if not isinstance(rows, list):
            return
        valid_rows = [
            row
            for row in rows
            if isinstance(row, dict)
            and isinstance(row.get("inputTokens"), (int, float))
            and not isinstance(row.get("inputTokens"), bool)
            and isinstance(row.get("outputTokens"), (int, float))
            and not isinstance(row.get("outputTokens"), bool)
        ]
        if not valid_rows:
            return

        input_tokens = sum(
            int(row.get("inputTokens", 0))
            + int(row.get("cacheReadTokens", 0))
            + int(row.get("cacheWriteTokens", 0))
            for row in valid_rows
        )
        cache_tokens = sum(int(row.get("cacheReadTokens", 0)) for row in valid_rows)
        output_tokens = sum(int(row.get("outputTokens", 0)) for row in valid_rows)
        context.n_input_tokens = input_tokens
        context.n_cache_tokens = cache_tokens
        context.n_output_tokens = output_tokens

        model_usage = {}
        complete_provider_cost = True
        for row in valid_rows:
            provider = row.get("provider") or "unknown"
            model = row.get("model") or "unknown"
            key = f"{provider}/{model}"
            entry = model_usage.setdefault(
                key,
                {
                    "n_input_tokens": 0,
                    "n_cache_tokens": 0,
                    "n_output_tokens": 0,
                    "cost_usd": None,
                },
            )
            entry["n_input_tokens"] += int(row.get("inputTokens", 0)) + int(row.get("cacheReadTokens", 0)) + int(row.get("cacheWriteTokens", 0))
            entry["n_cache_tokens"] += int(row.get("cacheReadTokens", 0))
            entry["n_output_tokens"] += int(row.get("outputTokens", 0))
            reported_cost = row.get("reportedCostUsd")
            reported_requests = row.get("reportedCostRequests", 0)
            requests = row.get("requests", 0)
            if (
                isinstance(reported_cost, (int, float))
                and not isinstance(reported_cost, bool)
                and isinstance(reported_requests, int)
                and not isinstance(reported_requests, bool)
                and isinstance(requests, int)
                and not isinstance(requests, bool)
                and reported_requests == requests
            ):
                entry["cost_usd"] = (entry["cost_usd"] or 0.0) + float(reported_cost)
            else:
                complete_provider_cost = False
        if not complete_provider_cost:
            for entry in model_usage.values():
                entry["cost_usd"] = None
        elif model_usage:
            context.cost_usd = sum(entry["cost_usd"] or 0.0 for entry in model_usage.values())
        context.model_usage = model_usage

        metadata = dict(context.metadata or {})
        metadata["harness_bench_usage"] = report
        context.metadata = metadata


def shell_quote(value: str) -> str:
    """Single-quote a value for the small YAML fragment above."""
    return "'" + value.replace("'", "''") + "'"
