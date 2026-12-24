"""The one gateway to the local model: an OpenAI-compatible chat endpoint (LM Studio or Ollama).

Settings come from .env: LLM_BASE_URL, LLM_MODEL, LLM_TIMEOUT. The reply is model output:
callers treat it as untrusted data and check it before use.
"""

from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request

from common import ROOT


def load_env() -> dict[str, str]:
    env = {}
    path = ROOT / ".env"
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    env.update({k: v for k, v in os.environ.items() if k.startswith("LLM_")})
    return env


class LLMError(RuntimeError):
    pass


class LLM:
    def __init__(self) -> None:
        env = load_env()
        self.base = env.get("LLM_BASE_URL", "http://127.0.0.1:1234/v1").rstrip("/")
        self.model = env.get("LLM_MODEL", "")
        self.timeout = float(env.get("LLM_TIMEOUT", "900"))
        if not self.model:
            raise LLMError("LLM_MODEL is not set. Copy .env.example to .env and set it.")

    def _post(self, path: str, body: dict) -> dict:
        req = urllib.request.Request(f"{self.base}{path}", data=json.dumps(body).encode("utf-8"),
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")[:500]
            raise LLMError(f"HTTP {e.code} from {self.base}{path}: {detail}") from None
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            raise LLMError(f"cannot reach {self.base} ({e}). Is the SSH tunnel open and the model loaded?") from None

    def ping(self) -> list[str]:
        try:
            with urllib.request.urlopen(f"{self.base}/models", timeout=15) as r:
                return [m["id"] for m in json.loads(r.read().decode("utf-8")).get("data", [])]
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            raise LLMError(f"cannot reach {self.base} ({e}). Is the SSH tunnel open?") from None

    def chat(self, messages: list[dict], schema: dict | None = None, max_tokens: int = 15000,
             temperature: float = 0.3) -> tuple[str, dict]:
        """Return (content, info). info has token counts and seconds."""
        body = {"model": self.model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}
        if schema is not None:
            body["response_format"] = {"type": "json_schema", "json_schema": {"name": "node", "strict": True, "schema": schema}}
        t0 = time.time()
        data = self._post("/chat/completions", body)
        choice = (data.get("choices") or [{}])[0]
        content = (choice.get("message") or {}).get("content") or ""
        info = {"seconds": round(time.time() - t0, 1), "finish": choice.get("finish_reason"), **(data.get("usage") or {})}
        return content, info


def extract_json(text: str):
    """Parse the JSON object in a reply that may carry a think block or a code fence."""
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, flags=re.S)
    if fence:
        text = fence.group(1)
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end < start:
        raise ValueError("the reply holds no JSON object")
    return json.loads(text[start : end + 1])
