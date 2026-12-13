import json
import os
import secrets
import tempfile
from pathlib import Path

from openminion import Agent, __version__


def configuration(config):
    model = os.environ["ANTHROPIC_MODEL"]
    url = os.environ["ANTHROPIC_BASE_URL"].rstrip("/")
    if not os.environ.get("ANTHROPIC_AUTH_TOKEN") or not url.startswith("https://"):
        raise SystemExit("Set a token and HTTPS endpoint.")
    config.write_text(json.dumps({
        "agents": {"default": {"provider": "openai"}},
        "providers": {"openai": {
            "model": model, "base_url": url, "api_key_env": "ANTHROPIC_AUTH_TOKEN"
        }}
    }), encoding="utf-8")
    return model


def main():
    challenge = secrets.token_hex(5)
    with tempfile.TemporaryDirectory() as root:
        config = Path(root) / "config.json"
        model = configuration(config)
        with Agent(config_path=str(config), tools=[], instructions="Reply with the requested text only.") as agent:
            result = agent.run(f"Reply exactly CHAINOVA_{challenge}")
            if result.text.strip().removeprefix("default: ").strip() != f"CHAINOVA_{challenge}":
                raise SystemExit("Unexpected response")
            print(f"PASS OpenMinion {__version__} model={model} session={result.session_id}")


if __name__ == "__main__":
    main()
