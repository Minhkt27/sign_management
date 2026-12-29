# Bản chạy KHÔNG cần người: dùng cho Task Scheduler tự kéo backup offsite hàng tuần.
# KHÔNG chạy tay file này — hãy chạy setup-offsite-schedule.ps1 một lần để cài lịch,
# lịch đó sẽ tự gọi file này. Chạy tay có người thì vẫn dùng pull-offsite.ps1 như cũ.
#
# Nó đọc mật khẩu zip đã lưu (mã hoá DPAPI, chỉ user này trên máy này giải được),
# gọi pull-offsite.ps1, và ghi nhật ký để sáng hôm sau soi được.
param(
    [string]$OutDir    = (Join-Path $HOME "SignaWay-saoluu"),
    [string]$Server    = "deploy@103.97.133.8",
    [string]$RemoteDir = "/opt/sign_management/backups",
    [string]$PwFile    = (Join-Path $env:LOCALAPPDATA "SignaWay\pull-pw.dpapi"),
    [string]$LogFile   = (Join-Path $env:LOCALAPPDATA "SignaWay\pull-offsite.log")
)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Definition

New-Item -ItemType Directory -Force (Split-Path -Parent $LogFile) | Out-Null
# UTF-8 CÓ BOM, ghi bằng .NET để nhật ký đọc đúng tiếng Việt ở mọi trình (Notepad, Get-Content)
# và không bị trộn mã hoá. BOM chỉ được ghi một lần lúc tạo file, các lần ghi thêm không lặp lại.
$enc = New-Object System.Text.UTF8Encoding($true)
function Log($m) {
    [System.IO.File]::AppendAllText($LogFile, ("{0}  {1}`r`n" -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $m), $enc)
}

try {
    if (-not (Test-Path $PwFile)) {
        throw "Chưa có file mật khẩu '$PwFile'. Chạy setup-offsite-schedule.ps1 một lần trước đã."
    }
    # DPAPI: chỉ đúng user này trên đúng máy này mới dựng lại được mật khẩu.
    # Đọc DÒNG ĐẦU (không -Raw): kèm ký tự xuống dòng thì ConvertTo-SecureString sẽ lỗi.
    $sec = Get-Content $PwFile | Select-Object -First 1 | ConvertTo-SecureString

    Log "=== Bắt đầu kéo offsite tự động (OutDir=$OutDir) ==="
    & (Join-Path $here "pull-offsite.ps1") -OutDir $OutDir -Server $Server -RemoteDir $RemoteDir -Password $sec | Out-Null
    Log "=== Xong: đã kéo một bản mới về $OutDir ==="
}
catch {
    $msg = $_.Exception.Message
    # "đã được tải về rồi" không phải lỗi: bản mới nhất trên server đã có file zip offsite.
    if ($msg -match "đã được tải về") {
        Log "OK: bản mới nhất đã có file zip offsite (không có gì mới để kéo)."
        exit 0
    }
    Log "LỖI: $msg"
    exit 1
}
