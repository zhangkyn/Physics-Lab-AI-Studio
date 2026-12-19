# 知行 · 高中物理实验室 Stdio MCP Server（Windows 零依赖 PowerShell 版）
# 适用于支持 stdio MCP 的任意 Agent/Harness（Claude Desktop / Cursor / Windsurf / Antigravity / Codex 等）
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File mcp/mcp_server.ps1
$ErrorActionPreference = 'SilentlyContinue'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$McpEndpoint = if ($env:PHYSICS_LAB_MCP_URL) { $env:PHYSICS_LAB_MCP_URL } else { 'http://127.0.0.1:8765/mcp' }

function Forward-McpJson([string]$jsonBody) {
    try {
        $req = [System.Net.HttpWebRequest]::Create($McpEndpoint)
        $req.Method = 'POST'
        $req.ContentType = 'application/json; charset=utf-8'
        $req.Accept = 'application/json'
        $req.Timeout = 30000
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonBody)
        $req.ContentLength = $bytes.Length
        $s = $req.GetRequestStream()
        $s.Write($bytes, 0, $bytes.Length)
        $s.Close()
        $resp = $req.GetResponse()
        $code = [int]$resp.StatusCode
        $sr = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8)
        $out = $sr.ReadToEnd()
        $sr.Close()
        $resp.Close()
        if ($code -eq 202) { return $null }
        return $out
    } catch {
        $idMatch = [regex]::Match($jsonBody, '"id"\s*:\s*([^,\}\s]+)')
        $idStr = if ($idMatch.Success) { $idMatch.Groups[1].Value } else { 'null' }
        $msg = "无法连接知行物理实验室 MCP 端点 ($McpEndpoint)，请先运行 server.ps1 或 server.py。"
        return "{""jsonrpc"":""2.0"",""id"":$idStr,""error"":{""code"":-32000,""message"":""$msg""}}"
    }
}

$stdin = [Console]::In
while ($true) {
    $line = $stdin.ReadLine()
    if ($null -eq $line) { break }
    $trimmed = $line.Trim()
    if ([string]::IsNullOrEmpty($trimmed)) { continue }

    $payload = $null
    if ($trimmed.StartsWith('Content-Length:', [System.StringComparison]::OrdinalIgnoreCase)) {
        $len = [int]($trimmed.Substring(15).Trim())
        while ($true) {
            $hdr = $stdin.ReadLine()
            if ($null -eq $hdr -or $hdr.Trim() -eq '') { break }
        }
        $buf = New-Object char[] $len
        $read = 0
        while ($read -lt $len) {
            $n = $stdin.Read($buf, $read, $len - $read)
            if ($n -le 0) { break }
            $read += $n
        }
        $payload = New-Object string (,$buf)
        $reply = Forward-McpJson $payload
        if ($null -ne $reply) {
            $outBytes = [System.Text.Encoding]::UTF8.GetBytes($reply)
            [Console]::Out.Write("Content-Length: $($outBytes.Length)`r`n`r`n$reply")
            [Console]::Out.Flush()
        }
    } elseif ($trimmed.StartsWith('{')) {
        $reply = Forward-McpJson $trimmed
        if ($null -ne $reply) {
            [Console]::Out.WriteLine($reply)
            [Console]::Out.Flush()
        }
    }
}
