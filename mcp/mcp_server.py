#!/usr/bin/env python3
"""
知行 · 高中物理实验室 Stdio MCP Server（跨平台 Python 标准库零依赖版）
支持任意 stdio MCP 客户端（Claude Desktop / Cursor / Antigravity / Codex / Gemini CLI）。
将标准 MCP JSON-RPC 2.0 请求转发至本地物理实验室服务（默认 http://127.0.0.1:8765/mcp）。
"""
import json
import os
import sys
import urllib.error
import urllib.request

MCP_URL = os.environ.get("PHYSICS_LAB_MCP_URL", "http://127.0.0.1:8765/mcp")


def forward_rpc(raw_json: str):
    req = urllib.request.Request(
        MCP_URL,
        data=raw_json.encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            if resp.status == 202:
                return None
            return resp.read().decode("utf-8", errors="replace")
    except Exception as exc:
        try:
            parsed = json.loads(raw_json)
            req_id = parsed.get("id")
        except Exception:
            req_id = None
        if req_id is None:
            return None
        return json.dumps(
            {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {
                    "code": -32000,
                    "message": f"无法连接知行物理实验室 MCP 端点 ({MCP_URL})，请先启动 server.py 或 server.ps1: {exc}",
                },
            },
            ensure_ascii=False,
        )


def main():
    stdin = sys.stdin.buffer
    stdout = sys.stdout.buffer
    while True:
        line = stdin.readline()
        if not line:
            break
        text = line.decode("utf-8", errors="replace").strip()
        if not text:
            continue
        if text.lower().startswith("content-length:"):
            length = int(text.split(":", 1)[1].strip())
            while True:
                hdr = stdin.readline()
                if not hdr or hdr.strip() == b"":
                    break
            body = stdin.read(length).decode("utf-8", errors="replace")
            reply = forward_rpc(body)
            if reply is not None:
                encoded = reply.encode("utf-8")
                stdout.write(f"Content-Length: {len(encoded)}\r\n\r\n".encode("ascii") + encoded)
                stdout.flush()
        elif text.startswith("{"):
            reply = forward_rpc(text)
            if reply is not None:
                stdout.write((reply + "\n").encode("utf-8"))
                stdout.flush()


if __name__ == "__main__":
    main()
