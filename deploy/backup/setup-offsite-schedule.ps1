# Cài MỘT LẦN: tự động kéo backup offsite hàng tuần, khỏi phải nhớ chạy tay.
#
#   powershell -ExecutionPolicy Bypass -File deploy\backup\setup-offsite-schedule.ps1
#   (tuỳ chọn)  -OutDir "E:\SaoLuu"  -DayOfWeek Monday  -At "12:30"
#
# Nó làm 3 việc:
#   1. Hỏi mật khẩu zip, lưu lại dạng mã hoá (DPAPI — chỉ tài khoản Windows này, trên
#      đúng máy này, mới giải được; ổ đĩa bị tháo ra máy khác thì vô dụng).
#   2. Tạo một tác vụ trong Task Scheduler chạy hàng tuần, tự gọi run-offsite-pull.ps1.
#   3. Chạy thử ngay một lần.
#
# LƯU Ý: tác vụ chạy khi bạn đã đăng nhập Windows. Nếu đúng giờ hẹn mà máy tắt/chưa đăng
# nhập, nó sẽ chạy bù ngay lần sau máy bật lại (đã bật StartWhenAvailable). Nên vẫn phải
# mở máy đều đặn. Đây là bản sao lưu DÀY THÊM, không thay cho việc giữ máy hoạt động.
param(
    [string]$OutDir    = (Join-Path $HOME "SignaWay-saoluu"),
    [string]$Server    = "deploy@103.97.133.8",
    [string]$RemoteDir = "/opt/sign_management/backups",
    [ValidateSet('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')]
    [string]$DayOfWeek = 'Monday',
    [string]$At        = '12:30',
    [string]$TaskName  = 'SignaWay - sao luu offsite'
)
$ErrorActionPreference = "Stop"
$here   = Split-Path -Parent $MyInvocation.MyCommand.Definition
$runner = Join-Path $here "run-offsite-pull.ps1"
if (-not (Test-Path $runner)) { throw "Không thấy $runner — chạy script này từ trong repo." }

$cfgDir = Join-Path $env:LOCALAPPDATA "SignaWay"
$pwFile = Join-Path $cfgDir "pull-pw.dpapi"
New-Item -ItemType Directory -Force $cfgDir | Out-Null

# --- 1. Mật khẩu zip -> lưu mã hoá ---
Write-Host "==> 1/3  Mật khẩu để mã hoá các file zip offsite"
Write-Host "    Dùng ĐÚNG MỘT mật khẩu cho mọi bản (để sau khôi phục bản nào cũng mở được)."
Write-Host "    Cất mật khẩu này vào trình quản lý mật khẩu — mất nó là mất luôn khả năng khôi phục."
$p1 = Read-Host "    Mật khẩu (>= 12 ký tự)" -AsSecureString
$p2 = Read-Host "    Nhập lại mật khẩu" -AsSecureString
$pw1 = [Net.NetworkCredential]::new("", $p1).Password
if ($pw1 -ne [Net.NetworkCredential]::new("", $p2).Password) { throw "Hai lần nhập không khớp." }
if ($pw1.Length -lt 12) { throw "Mật khẩu quá ngắn (cần >= 12 ký tự)." }

# ConvertFrom-SecureString không kèm -Key => mã hoá bằng DPAPI (gắn với user + máy).
$p1 | ConvertFrom-SecureString | Set-Content -Path $pwFile -Encoding ASCII
# Khoá quyền: chỉ đúng chủ nhân đọc được file mật khẩu.
icacls $pwFile /inheritance:r /grant:r "$($env:USERNAME):F" *> $null
Write-Host "    Đã lưu (mã hoá) tại $pwFile"

# --- 2. Đăng ký lịch tuần ---
Write-Host "==> 2/3  Đăng ký lịch tự chạy hàng tuần ($DayOfWeek lúc $At)"
$argLine = "-NoProfile -ExecutionPolicy Bypass -File `"$runner`" " +
           "-OutDir `"$OutDir`" -Server `"$Server`" -RemoteDir `"$RemoteDir`""
$action    = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $argLine
$trigger   = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $DayOfWeek -At $At
$settings  = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger `
    -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "    Đã tạo tác vụ '$TaskName'"

# --- 3. Chạy thử ---
Write-Host "==> 3/3  Chạy thử ngay một lần"
Start-ScheduledTask -TaskName $TaskName
Write-Host ""
Write-Host "Xong. Vài phút nữa xem nhật ký: $cfgDir\pull-offsite.log"
Write-Host "Các file zip sẽ nằm ở: $OutDir"
Write-Host ""
Write-Host "Xem lần chạy gần nhất :  Get-ScheduledTaskInfo -TaskName '$TaskName'"
Write-Host "Chạy thủ công ngay    :  Start-ScheduledTask -TaskName '$TaskName'"
Write-Host "Gỡ lịch               :  Unregister-ScheduledTask -TaskName '$TaskName' -Confirm:`$false"
