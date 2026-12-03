"""Harbor installed agent that runs DeepSeek Harness inside the task container.

Harbor calls `install()` before the trial (network is available in the setup
phase) and `run()` in the agent phase with the task instruction. The task's own
verifier remains the scoring authority; this file only launches DSH.

Pin the runtime with the environment variables below (the plugin sets them):

  HB_DSH_VERSION   @deepseek-ai/dsh version, default 0.2.2-rc.5
  HB_DSH_NODE      Node.js version, default 24.11.0
  HB_DSH_MODEL     model id, optional; defaults to the headless profile model
  DEEPSEEK_API_KEY provider key, read from the Harbor agent environment

The key is kept in the agent process environment and is never written into the
task container filesystem. If Harbor does not forward the key, DSH exits with
MISSING_CREDENTIAL and the trial is recorded as failed, not scored.
"""

from __future__ import annotations

import base64
import os

from harbor.agents.installed.base import BaseInstalledAgent, with_prompt_template
from harbor.environments.base import BaseEnvironment
from harbor.models.agent.context import AgentContext

DSH_VERSION = os.environ.get("HB_DSH_VERSION", "0.2.2-rc.5")
NODE_VERSION = os.environ.get("HB_DSH_NODE", "24.11.0")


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
dsh --version
"""
        await self.exec_as_root(environment, command=script)

    @with_prompt_template
    async def run(
        self,
        instruction: str,
        environment: BaseEnvironment,
        context: AgentContext,
    ) -> None:
        # The model id is parsed by Harbor from -m; fall back to the headless
        # profile default when the adapter did not supply one.
        model = (os.environ.get("HB_DSH_MODEL") or getattr(self, "model_name", None) or "").strip()
        model = model.split("/", 1)[-1] if model else ""
        model_line = f"    model: {shell_quote(model)}\n" if model else ""
        encoded = base64.b64encode(instruction.encode("utf-8")).decode("ascii")
        # Write the profile overlay and the credential file outside the task
        # workspace, then run DSH with the instruction on stdin.
        script = f"""
set -eu
mkdir -p "$HOME/.dsh/profiles/headless"
cat > "$HOME/.dsh/profiles/headless/cordis.patch.yml" <<'YAML'
- id: agent-default-model
  config:
    provider: deepseek-official
{model_line}YAML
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


def shell_quote(value: str) -> str:
    """Single-quote a value for the small YAML fragment above."""
    return "'" + value.replace("'", "''") + "'"
