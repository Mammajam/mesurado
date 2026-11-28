"""The Kiro custom agent is well formed, read-only and wired to a configured MCP server."""

from __future__ import annotations

import json
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
AGENT = ROOT / ".kiro" / "agents" / "pack-auditor.md"


def test_pack_auditor_is_read_only_and_uses_the_validator():
    _, front, body = AGENT.read_text(encoding="utf-8").split("---\n", 2)
    agent = yaml.safe_load(front)
    servers = json.loads((ROOT / ".kiro" / "settings" / "mcp.json").read_text(encoding="utf-8"))["mcpServers"]
    assert agent["name"] == AGENT.stem and agent["description"] and body.strip()
    assert set(agent["tools"]) == {"read", "@pack-validator"}
    assert "pack-validator" in servers and agent["includeMcpJson"] is True
