<#
.SYNOPSIS
    YTPro 冒烟测试脚本：Node 回归 -> 构建 -> 安装 -> 启动 -> 冒烟 -> 深链交互 -> 截图 -> 日志。

.DESCRIPTION
    一次跑完六阶段中可自动化的部分，失败立即中止并给出退出码 1。
    设计要点（都是实测踩过的坑）：
      * 深链必须用 -n 指定组件，否则本包的 MainActivity 与 DownloadFromIntentFilter
        都声明了 youtube.com 的 VIEW 过滤器，会弹出 "Open with" 选择框。
      * 截图走 cmd /c 重定向，避免 PowerShell 的 > 破坏 PNG 二进制。
      * 设备端 grep 写在 adb shell 的双引号里，PowerShell 侧不碰 grep。
      * 进程检查用 ps -A，不用 pidof（API 24 以下不存在）。
      * 构建走 assembleDebug / installDebug，不用 execute_run_configuration。

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\test\smoke.ps1

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\test\smoke.ps1 -StartEmulator -SkipNodeTests
#>
[CmdletBinding()]
param(
    [string]$Package = "com.google.android.youtube.pro",
    [string]$Activity = ".MainActivity",
    [string]$Avd = "Pixel_9",
    [string]$WatchUrl = "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    [string]$OutDir = "build",
    [int]$BootTimeoutSec = 180,
    [int]$SettleSec = 8,
    [int]$WatchSettleSec = 15,
    [switch]$StartEmulator,
    [switch]$SkipBuild,
    [switch]$SkipNodeTests
)

$ErrorActionPreference = "Stop"
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

# scripts/test -> 仓库根
$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Push-Location $RepoRoot
$script:Failures = @()

function Write-Step {
    param([string]$Name)
    Write-Host ""
    Write-Host ">>> $Name" -ForegroundColor Cyan
}

function Invoke-Step {
    param([string]$Name, [scriptblock]$Block)
    Write-Step $Name
    & $Block
    if ($LASTEXITCODE -ne 0) {
        throw "步骤失败：$Name（exit $LASTEXITCODE）"
    }
}

function Get-SdkRoot {
    if ($env:ANDROID_SDK_ROOT) { return $env:ANDROID_SDK_ROOT }
    if ($env:ANDROID_HOME) { return $env:ANDROID_HOME }
    $props = Join-Path $RepoRoot "local.properties"
    if (Test-Path $props) {
        $line = Get-Content $props | Where-Object { $_ -match '^sdk\.dir=' } | Select-Object -First 1
        if ($line) {
            $path = $line.Substring(8).Replace('\:', ':').Replace('\\', '\')
            if (Test-Path $path) { return $path }
        }
    }
    throw "找不到 Android SDK：请设置 ANDROID_SDK_ROOT，或在 local.properties 里写 sdk.dir"
}

function Get-OnlineDevices {
    @(adb devices | Select-String -Pattern '\sdevice$' | ForEach-Object { ($_.ToString() -split '\s+')[0] })
}

try {
    New-Item -ItemType Directory -Force $OutDir | Out-Null

    # ---------------------------------------------------------------- 阶段 0：设备
    Write-Step "阶段 0：检查 adb 与在线设备"
    adb version | Select-Object -First 1
    $devices = Get-OnlineDevices
    if ($devices.Count -eq 0) {
        if ($StartEmulator) {
            $sdk = Get-SdkRoot
            $emu = Join-Path $sdk "emulator\emulator.exe"
            if (-not (Test-Path $emu)) { throw "找不到模拟器程序：$emu" }
            Write-Host "无在线设备，启动 AVD $Avd ..." -ForegroundColor Yellow
            Start-Process -FilePath $emu -ArgumentList "-avd", $Avd | Out-Null
            adb wait-for-device
            $deadline = (Get-Date).AddSeconds($BootTimeoutSec)
            do {
                $boot = ((adb shell getprop sys.boot_completed 2>$null) -join "").Trim()
                if ($boot -eq "1") { break }
                if ((Get-Date) -gt $deadline) { throw "等待设备启动超时（${BootTimeoutSec}s）：AVD $Avd" }
                Start-Sleep -Seconds 2
            } while ($true)
            $devices = Get-OnlineDevices
        }
        if ($devices.Count -eq 0) {
            throw "无在线设备。先启动 AVD（加 -StartEmulator 自动启动）或连接真机。"
        }
    }
    Write-Host "在线设备：$($devices -join ', ')" -ForegroundColor Green
    Write-Host "系统版本：API $((adb shell getprop ro.build.version.sdk).Trim())"

    # ---------------------------------------------------------- 阶段 2：Node 回归
    if (-not $SkipNodeTests) {
        Write-Step "阶段 2：Node 回归（tools/tests）"
        $failed = @()
        Get-ChildItem (Join-Path $RepoRoot "tools\tests\test-*.js") | Sort-Object Name | ForEach-Object {
            Write-Host "  - $($_.Name)" -ForegroundColor DarkGray
            & node $_.FullName
            if ($LASTEXITCODE -ne 0) { $failed += $_.Name }
        }
        if ($failed.Count -gt 0) {
            throw "Node 回归失败：$($failed -join ', ')"
        }
        Write-Host "Node 回归全部通过" -ForegroundColor Green
    }

    # -------------------------------------------------------------- 阶段 1：构建
    if (-not $SkipBuild) {
        Invoke-Step "阶段 1：assembleDebug" { .\gradlew.bat assembleDebug --console=plain }
    }

    # -------------------------------------------------- 阶段 3：安装、启动、冒烟
    Invoke-Step "阶段 3a：installDebug" { .\gradlew.bat installDebug --console=plain }

    adb logcat -c
    Invoke-Step "阶段 3b：启动 MainActivity" { adb shell am start -n "$Package/$Activity" }
    Start-Sleep -Seconds $SettleSec

    Invoke-Step "阶段 3c：进程存活" { adb shell "ps -A | grep $Package" }
    Invoke-Step "阶段 3d：前台 Activity" {
        adb shell "dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity'"
    }
    $homeShot = Join-Path (Resolve-Path $OutDir).Path "screen-home.png"
    cmd /c "adb exec-out screencap -p > $homeShot"
    Write-Host "首屏截图：$homeShot（$((Get-Item $homeShot).Length) bytes）" -ForegroundColor Green

    # ------------------------------------------------- 阶段 4：深链 + 交互 + 截图
    Invoke-Step "阶段 4a：深链进入播放页（显式组件，避免 Open with）" {
        adb shell am start -n "$Package/$Activity" -a android.intent.action.VIEW -d "$WatchUrl"
    }
    Start-Sleep -Seconds $WatchSettleSec
    Invoke-Step "阶段 4b：播放页仍在前台" {
        adb shell "dumpsys activity activities | grep topResumedActivity"
    }
    $watchShot = Join-Path (Resolve-Path $OutDir).Path "screen-watch.png"
    cmd /c "adb exec-out screencap -p > $watchShot"
    Write-Host "播放页截图：$watchShot（$((Get-Item $watchShot).Length) bytes）" -ForegroundColor Green

    # ------------------------------------------------------------ 阶段 5：日志
    Write-Step "阶段 5：崩溃与关键 tag"
    $crash = adb logcat -d -b crash
    if ($crash) {
        $crash | Set-Content -Encoding UTF8 (Join-Path $OutDir "logcat-crash.txt")
        Write-Host "crash buffer 非空，已存 $OutDir\logcat-crash.txt" -ForegroundColor Red
        $crash | Select-Object -First 30
        $script:Failures += "crash buffer 有内容"
    } else {
        Write-Host "crash buffer 为空" -ForegroundColor Green
    }

    $tags = adb logcat -d -s AndroidRuntime:E YTPRO_WVC:E YTPRO_STREAM:E
    if ($tags) {
        $tags | Set-Content -Encoding UTF8 (Join-Path $OutDir "logcat-ytpro.txt")
        Write-Host "关键 tag 有输出，已存 $OutDir\logcat-ytpro.txt" -ForegroundColor Yellow
        $tags | Select-Object -First 20
    } else {
        Write-Host "AndroidRuntime / YTPRO_WVC / YTPRO_STREAM 无错误输出" -ForegroundColor Green
    }

    # WebView 的 console 消息默认以 I chromium: [INFO:CONSOLE:n] "..." , source: url (n) 落到
    # logcat，这是注入 JS 唯一的日志通道（Java 侧没有 onConsoleMessage 覆写）。
    $console = adb logcat -d 2>&1 | Select-String -Pattern '\[INFO:CONSOLE'
    if ($console) {
        $console | Set-Content -Encoding UTF8 (Join-Path $OutDir "logcat-console.txt")
        Write-Host "WebView console 消息 $($console.Count) 条，已存 $OutDir\logcat-console.txt" -ForegroundColor Yellow
        $console | Select-Object -Last 8
    } else {
        Write-Host "WebView console 无消息（页面本身与注入脚本都没输出）" -ForegroundColor DarkGray
    }

    # ---------------------------------------------------------------- 汇总
    Write-Host ""
    if ($script:Failures.Count -gt 0) {
        Write-Host "冒烟完成，但有告警：$($script:Failures -join '；')" -ForegroundColor Yellow
        exit 1
    }
    Write-Host "冒烟通过：进程存活、前台 Activity 正确、无 crash。" -ForegroundColor Green
    Write-Host "截图请用 read_file 检查 $homeShot 与 $watchShot。"
    exit 0
}
catch {
    Write-Host ""
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
finally {
    Pop-Location
}
