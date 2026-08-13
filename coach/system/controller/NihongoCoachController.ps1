[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet("help", "version", "preflight", "prepare", "status", "shutdown", "shutdown-probe", "abort", "release", "cleanup", "__guard", "__lock-display")]
    [string]$Command = "help",

    [int]$SampleMs = 0,
    [int]$LockDelay = 0,
    [int]$DisplayDelay = 0,
    [string]$Ticket = "",
    [int]$Delay = 0,
    [int]$ProcessId = 0,
    [ValidateSet("graceful", "force")]
    [string]$CleanupMode = "graceful"
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$ControllerVersion = "1.1.0"
$InstallRoot = $PSScriptRoot
$ConfigPath = Join-Path $InstallRoot "config.json"
$StatePath = Join-Path $InstallRoot "state.json"
$GuardMutexName = "Local\NihongoCoachController.Guard"
$GuardStopEventName = "Local\NihongoCoachController.Guard.Stop"
$PowerShellExe = (Get-Command powershell.exe -ErrorAction Stop).Source

Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

public static class NihongoCoachNative
{
    public const uint ES_CONTINUOUS = 0x80000000;
    public const uint ES_SYSTEM_REQUIRED = 0x00000001;
    public const uint WM_SYSCOMMAND = 0x0112;
    public const int SC_MONITORPOWER = 0xF170;
    public const uint SMTO_ABORTIFHUNG = 0x0002;
    public static readonly IntPtr HWND_BROADCAST = new IntPtr(0xffff);

    [StructLayout(LayoutKind.Sequential)]
    public struct SYSTEM_POWER_STATUS
    {
        public byte ACLineStatus;
        public byte BatteryFlag;
        public byte BatteryLifePercent;
        public byte SystemStatusFlag;
        public int BatteryLifeTime;
        public int BatteryFullLifeTime;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct IO_COUNTERS
    {
        public ulong ReadOperationCount;
        public ulong WriteOperationCount;
        public ulong OtherOperationCount;
        public ulong ReadTransferCount;
        public ulong WriteTransferCount;
        public ulong OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct LUID
    {
        public uint LowPart;
        public int HighPart;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct TOKEN_PRIVILEGES
    {
        public uint PrivilegeCount;
        public LUID Luid;
        public uint Attributes;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern uint SetThreadExecutionState(uint esFlags);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool LockWorkStation();

    [DllImport("user32.dll", SetLastError = true)]
    public static extern IntPtr SendMessageTimeout(
        IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam,
        uint flags, uint timeout, out IntPtr result);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetSystemPowerStatus(out SYSTEM_POWER_STATUS status);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetProcessIoCounters(IntPtr processHandle, out IO_COUNTERS counters);

    [DllImport("advapi32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool OpenProcessToken(IntPtr processHandle, uint desiredAccess, out IntPtr tokenHandle);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool LookupPrivilegeValue(string systemName, string name, out LUID luid);

    [DllImport("advapi32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool AdjustTokenPrivileges(
        IntPtr tokenHandle, bool disableAllPrivileges,
        ref TOKEN_PRIVILEGES newState, int bufferLength,
        IntPtr previousState, IntPtr returnLength);

    [DllImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CloseHandle(IntPtr handle);

    public static bool TryEnableShutdownPrivilege(out int error)
    {
        const uint TOKEN_ADJUST_PRIVILEGES = 0x0020;
        const uint TOKEN_QUERY = 0x0008;
        const uint SE_PRIVILEGE_ENABLED = 0x00000002;
        const int ERROR_NOT_ALL_ASSIGNED = 1300;
        error = 0;
        IntPtr token;
        if (!OpenProcessToken(Process.GetCurrentProcess().Handle, TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, out token))
        {
            error = Marshal.GetLastWin32Error();
            return false;
        }
        try
        {
            LUID luid;
            if (!LookupPrivilegeValue(null, "SeShutdownPrivilege", out luid))
            {
                error = Marshal.GetLastWin32Error();
                return false;
            }
            TOKEN_PRIVILEGES privileges = new TOKEN_PRIVILEGES();
            privileges.PrivilegeCount = 1;
            privileges.Luid = luid;
            privileges.Attributes = SE_PRIVILEGE_ENABLED;
            if (!AdjustTokenPrivileges(token, false, ref privileges, 0, IntPtr.Zero, IntPtr.Zero))
            {
                error = Marshal.GetLastWin32Error();
                return false;
            }
            error = Marshal.GetLastWin32Error();
            return error != ERROR_NOT_ALL_ASSIGNED;
        }
        finally { CloseHandle(token); }
    }
}
'@

function Write-Json {
    param([Parameter(Mandatory = $true)]$Value)
    $Value | ConvertTo-Json -Depth 12 -Compress:$false
}

function Stop-WithError {
    param([string]$Code, [string]$Message, [int]$ExitCode = 1, [string]$Detail = "")
    Write-Json ([ordered]@{ ok = $false; error = $Code; message = $Message; detail = $Detail })
    exit $ExitCode
}

function Read-Config {
    if (-not (Test-Path -LiteralPath $ConfigPath)) {
        Stop-WithError "not_installed" "Controller config not found: $ConfigPath" 2
    }
    return Get-Content -Raw -Encoding utf8 -LiteralPath $ConfigPath | ConvertFrom-Json
}

function New-DefaultState {
    return [pscustomobject][ordered]@{
        Mode = "idle"
        GuardPid = $null
        PreparedAt = $null
        LockScheduledAt = $null
        DisplayOffScheduledAt = $null
        ShutdownScheduledAt = $null
        LastTicketPath = $null
        LastError = $null
        UpdatedAt = (Get-Date).ToString("o")
    }
}

function Read-State {
    if (-not (Test-Path -LiteralPath $StatePath)) { return New-DefaultState }
    try { return Get-Content -Raw -Encoding utf8 -LiteralPath $StatePath | ConvertFrom-Json }
    catch {
        $state = New-DefaultState
        $state.LastError = "state_file_invalid"
        return $state
    }
}

function Save-State {
    param([Parameter(Mandatory = $true)]$State)
    $State.UpdatedAt = (Get-Date).ToString("o")
    $tempPath = "$StatePath.tmp"
    $State | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $tempPath -Encoding utf8
    Move-Item -LiteralPath $tempPath -Destination $StatePath -Force
}

function Test-ProcessAlive {
    param($TargetProcessId)
    if ($null -eq $TargetProcessId) { return $false }
    try { return $null -ne (Get-Process -Id ([int]$TargetProcessId) -ErrorAction Stop) }
    catch { return $false }
}

function Get-ReconciledState {
    $state = Read-State
    $changed = $false
    $guardRunning = Test-ProcessAlive $state.GuardPid

    if ($state.Mode -eq "shutdown_scheduled" -and $null -ne $state.ShutdownScheduledAt) {
        try {
            $scheduled = [DateTimeOffset]::Parse([string]$state.ShutdownScheduledAt)
            if ($scheduled -lt [DateTimeOffset]::Now) {
                $state.Mode = "idle"
                $state.ShutdownScheduledAt = $null
                $state.LockScheduledAt = $null
                $state.DisplayOffScheduledAt = $null
                $state.LastError = $null
                $changed = $true
            }
        } catch {
            $state.Mode = "idle"
            $state.ShutdownScheduledAt = $null
            $state.LastError = "invalid_shutdown_timestamp_reconciled"
            $changed = $true
        }
    }

    if ($state.Mode -eq "prepared" -and -not $guardRunning) {
        $state.Mode = "idle"
        $state.LockScheduledAt = $null
        $state.DisplayOffScheduledAt = $null
        $state.LastError = "guard_not_running_state_reconciled"
        $changed = $true
    }

    if (-not $guardRunning -and $null -ne $state.GuardPid) {
        $state.GuardPid = $null
        $changed = $true
    }
    if ($changed) { Save-State $state }

    return [pscustomobject]@{
        State = $state
        Reconciled = $changed
        GuardRunning = $guardRunning
    }
}

function Get-IoTotal {
    param([System.Diagnostics.Process]$Process)
    try {
        $counters = New-Object NihongoCoachNative+IO_COUNTERS
        if ([NihongoCoachNative]::GetProcessIoCounters($Process.Handle, [ref]$counters)) {
            return [uint64]($counters.ReadTransferCount + $counters.WriteTransferCount + $counters.OtherTransferCount)
        }
    } catch {}
    return [uint64]0
}

function Get-ProtectedNames {
    param($Config)
    $values = @(
        "nihongocoachcontroller", "codex", "chatgpt", "explorer", "dwm", "sihost",
        "taskhostw", "runtimebroker", "searchhost", "startmenuexperiencehost",
        "shellexperiencehost", "textinputhost", "ctfmon", "securityhealthsystray",
        "lockapp", "logonui", "applicationframehost", "systemsettings"
    )
    if ($null -ne $Config.ProtectedProcessNames) { $values += @($Config.ProtectedProcessNames) }
    $set = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    foreach ($value in $values) { [void]$set.Add([string]$value) }
    return ,$set
}

function Get-AlwaysBlockNames {
    param($Config)
    $values = @("kakaotalk", "line", "telegram", "discord", "slack", "teams", "ms-teams")
    if ($null -ne $Config.AlwaysBlockProcessNames) { $values += @($Config.AlwaysBlockProcessNames) }
    $set = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    foreach ($value in $values) { [void]$set.Add([string]$value) }
    return ,$set
}

function Get-ProcessBlockers {
    param($Config, [int]$DurationMs)
    $currentSession = (Get-Process -Id $PID).SessionId
    $protected = Get-ProtectedNames $Config
    $alwaysBlock = Get-AlwaysBlockNames $Config
    $before = @{}
    $candidates = @()

    foreach ($process in Get-Process) {
        try {
            if ($process.Id -eq $PID -or $process.SessionId -ne $currentSession) { continue }
            $candidates += $process
            $before[$process.Id] = [pscustomobject]@{
                CpuMs = $process.TotalProcessorTime.TotalMilliseconds
                Io = Get-IoTotal $process
            }
        } catch {}
    }

    Start-Sleep -Milliseconds $DurationMs
    $blockers = @()
    foreach ($process in $candidates) {
        try {
            $process.Refresh()
            if ($protected.Contains($process.ProcessName)) { continue }
            $first = $before[$process.Id]
            if ($null -eq $first) { continue }
            $seconds = [Math]::Max(0.25, $DurationMs / 1000.0)
            $ioPerSecond = [Math]::Max(0, (Get-IoTotal $process) - [uint64]$first.Io) / $seconds
            $cpuPercent = [Math]::Max(0, $process.TotalProcessorTime.TotalMilliseconds - $first.CpuMs) / ($DurationMs * [Environment]::ProcessorCount) * 100
            $hasWindow = $process.MainWindowHandle -ne [IntPtr]::Zero -and -not [string]::IsNullOrWhiteSpace($process.MainWindowTitle)
            $responding = if ($hasWindow) { $process.Responding } else { $true }
            $reasons = @()
            if ($hasWindow) { $reasons += "visible application is still open" }
            if (-not $hasWindow -and $alwaysBlock.Contains($process.ProcessName)) { $reasons += "user application is still running in background" }
            if (-not $responding) { $reasons += "application is not responding" }
            if ($ioPerSecond -ge [double]$Config.IoBytesPerSecondThreshold) { $reasons += "background I/O is still active" }
            if ($cpuPercent -ge [double]$Config.CpuPercentThreshold) { $reasons += "background CPU activity is high" }
            if ($reasons.Count -gt 0) {
                $blockers += [pscustomobject][ordered]@{
                    pid = $process.Id
                    name = $process.ProcessName
                    window_title = $process.MainWindowTitle
                    responding = $responding
                    io_bytes_per_second = [Math]::Round($ioPerSecond)
                    cpu_percent = [Math]::Round($cpuPercent, 1)
                    reason = ($reasons -join "; ")
                }
            }
        } catch {
            # A process that exits during sampling is no longer a blocker.
        }
    }
    return @($blockers | Sort-Object -Property @{Expression = "io_bytes_per_second"; Descending = $true}, name)
}

function Get-Preflight {
    param($Config, [int]$DurationMs)
    $powerStatus = New-Object NihongoCoachNative+SYSTEM_POWER_STATUS
    $powerQueryOk = [NihongoCoachNative]::GetSystemPowerStatus([ref]$powerStatus)
    $acPower = $powerQueryOk -and $powerStatus.ACLineStatus -eq 1
    $privilegeError = 0
    $shutdownPrivilege = [NihongoCoachNative]::TryEnableShutdownPrivilege([ref]$privilegeError)
    $currentSession = (Get-Process -Id $PID).SessionId
    $codexProcesses = @(
        Get-Process | Where-Object {
            try {
                $_.SessionId -eq $currentSession -and ($_.ProcessName -match "(?i)codex|chatgpt")
            } catch { $false }
        } | Select-Object Id, ProcessName
    )
    $blockers = @(Get-ProcessBlockers $Config $DurationMs)
    if (-not $acPower) {
        $blockers = @([pscustomobject]@{ pid = 0; name = "power"; window_title = ""; responding = $true; io_bytes_per_second = 0; cpu_percent = 0; reason = "AC power is not connected" }) + $blockers
    }
    if (-not $shutdownPrivilege) {
        $blockers = @([pscustomobject]@{ pid = 0; name = "shutdown_privilege"; window_title = ""; responding = $true; io_bytes_per_second = 0; cpu_percent = 0; reason = "SeShutdownPrivilege unavailable: $privilegeError" }) + $blockers
    }
    if ($codexProcesses.Count -eq 0) {
        $blockers = @([pscustomobject]@{ pid = 0; name = "codex"; window_title = ""; responding = $true; io_bytes_per_second = 0; cpu_percent = 0; reason = "No Codex/ChatGPT process was detected" }) + $blockers
    }
    $state = Read-State
    return [pscustomobject][ordered]@{
        status = if ($blockers.Count -eq 0) { "ready" } else { "attention_required" }
        checked_at = (Get-Date).ToString("o")
        ac_power_connected = $acPower
        shutdown_privilege_available = $shutdownPrivilege
        codex_process_count = $codexProcesses.Count
        keep_awake_guard_running = (Test-ProcessAlive $state.GuardPid)
        blockers = $blockers
    }
}

function Start-ControllerChild {
    param([string]$InternalCommand, [string[]]$Arguments = @())
    $argumentText = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$PSCommandPath`" $InternalCommand"
    if ($Arguments.Count -gt 0) { $argumentText += " " + ($Arguments -join " ") }
    return Start-Process -FilePath $PowerShellExe -ArgumentList $argumentText -WindowStyle Hidden -PassThru
}

function Ensure-Guard {
    $state = Read-State
    if (Test-ProcessAlive $state.GuardPid) { return [int]$state.GuardPid }
    $child = Start-ControllerChild "__guard"
    for ($index = 0; $index -lt 20; $index++) {
        Start-Sleep -Milliseconds 250
        $state = Read-State
        if (Test-ProcessAlive $state.GuardPid) { return [int]$state.GuardPid }
    }
    if ($child.HasExited) { throw "Keep-awake guard exited with code $($child.ExitCode)" }
    throw "Keep-awake guard did not become ready"
}

function Test-ShutdownTicket {
    param($Config, [string]$TicketPath)
    try {
        $resolvedTicket = (Resolve-Path -LiteralPath $TicketPath).Path
        $ticketData = Get-Content -Raw -Encoding utf8 -LiteralPath $resolvedTicket | ConvertFrom-Json
        if (-not $ticketData.Ready -or $ticketData.Phase -ne "shutdown") { throw "Ticket is not a ready shutdown ticket" }
        if ([DateTimeOffset]::Parse($ticketData.ExpiresAt) -le [DateTimeOffset]::Now) { throw "Ticket has expired" }
        $projectRoot = [IO.Path]::GetFullPath([string]$Config.ProjectRoot).TrimEnd("\")
        if ([IO.Path]::GetFullPath([string]$ticketData.ProjectRoot).TrimEnd("\") -ne $projectRoot) { throw "Ticket project root does not match controller config" }
        $verified = 0
        foreach ($property in $ticketData.Files.PSObject.Properties) {
            $filePath = [IO.Path]::GetFullPath($property.Name)
            if (-not $filePath.StartsWith($projectRoot + "\", [StringComparison]::OrdinalIgnoreCase)) { throw "Ticket file is outside project root: $filePath" }
            if (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) { throw "Ticket file is missing: $filePath" }
            $actual = (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash.ToLowerInvariant()
            if ($actual -ne ([string]$property.Value).ToLowerInvariant()) { throw "File changed after validation: $filePath" }
            $verified++
        }
        if ($verified -eq 0) { throw "Ticket contains no file hashes" }
        return [pscustomobject]@{ ok = $true; message = "Ticket and file hashes are valid"; ticket_path = $resolvedTicket; verified_file_count = $verified }
    } catch {
        return [pscustomobject]@{ ok = $false; message = $_.Exception.Message; ticket_path = $TicketPath; verified_file_count = 0 }
    }
}

try {
    if ($Command -eq "help") {
        @"
NihongoCoachController commands:
  version
  preflight [-SampleMs N]
  prepare [-LockDelay N] [-DisplayDelay N]
  status
  shutdown -Ticket PATH [-Delay N]
  shutdown-probe
  abort
  release
  cleanup -ProcessId N -CleanupMode graceful|force
"@
        exit 0
    }
    if ($Command -eq "version") {
        Write-Json ([ordered]@{ ok = $true; version = $ControllerVersion })
        exit 0
    }

    $config = Read-Config
    if ($SampleMs -le 0) { $SampleMs = [int]$config.ProcessSampleMilliseconds }

    switch ($Command) {
        "preflight" {
            $report = Get-Preflight $config $SampleMs
            Write-Json $report
            if ($report.status -ne "ready") { exit 3 }
        }
        "prepare" {
            $report = Get-Preflight $config $SampleMs
            if ($report.status -ne "ready") {
                Write-Json ([ordered]@{ ok = $false; status = "attention_required"; preflight = $report })
                exit 3
            }
            if ($LockDelay -le 0) { $LockDelay = [int]$config.LockDelaySeconds }
            if ($DisplayDelay -le 0) { $DisplayDelay = [int]$config.DisplayDelaySeconds }
            if ($LockDelay -lt 5 -or $LockDelay -gt 120) { throw "LockDelay must be 5..120 seconds" }
            if ($DisplayDelay -le $LockDelay -or $DisplayDelay -gt 180) { throw "DisplayDelay must be greater than LockDelay and no more than 180 seconds" }
            $guardPid = Ensure-Guard
            [void](Start-ControllerChild "__lock-display" @("-LockDelay", $LockDelay, "-DisplayDelay", $DisplayDelay))
            $state = Read-State
            $state.Mode = "prepared"
            $state.GuardPid = $guardPid
            $state.PreparedAt = (Get-Date).ToString("o")
            $state.LockScheduledAt = (Get-Date).AddSeconds($LockDelay).ToString("o")
            $state.DisplayOffScheduledAt = (Get-Date).AddSeconds($DisplayDelay).ToString("o")
            $state.LastError = $null
            Save-State $state
            Write-Json ([ordered]@{ ok = $true; status = "prepared"; guard_pid = $guardPid; lock_in_seconds = $LockDelay; display_off_in_seconds = $DisplayDelay })
        }
        "status" {
            $reconciled = Get-ReconciledState
            $state = $reconciled.State
            Write-Json ([ordered]@{
                ok = $true; version = $ControllerVersion; mode = $state.Mode
                guard_running = $reconciled.GuardRunning; guard_pid = $state.GuardPid
                state_reconciled = $reconciled.Reconciled
                prepared_at = $state.PreparedAt; lock_scheduled_at = $state.LockScheduledAt
                display_off_scheduled_at = $state.DisplayOffScheduledAt; shutdown_scheduled_at = $state.ShutdownScheduledAt
                last_error = $state.LastError; project_root = $config.ProjectRoot
            })
        }
        "shutdown" {
            if ([string]::IsNullOrWhiteSpace($Ticket)) { Stop-WithError "ticket_required" "shutdown requires -Ticket PATH" 2 }
            $ticketResult = Test-ShutdownTicket $config $Ticket
            if (-not $ticketResult.ok) { Write-Json ([ordered]@{ ok = $false; status = "validation_failed"; ticket = $ticketResult }); exit 4 }
            $report = Get-Preflight $config $SampleMs
            if ($report.status -ne "ready") { Write-Json ([ordered]@{ ok = $false; status = "attention_required"; preflight = $report }); exit 3 }
            if ($Delay -le 0) { $Delay = [int]$config.DefaultShutdownDelaySeconds }
            if ($Delay -lt 30 -or $Delay -gt 900) { throw "Delay must be 30..900 seconds" }
            $shutdownArgs = @("/s")
            if ([bool]$config.ForceShutdown) { $shutdownArgs += "/f" }
            $shutdownArgs += @("/t", $Delay, "/d", "p:0:0", "/c", "Nihongo Coach save and validation succeeded")
            & shutdown.exe @shutdownArgs
            if ($LASTEXITCODE -ne 0) { Stop-WithError "shutdown_schedule_failed" "shutdown.exe returned $LASTEXITCODE" 5 }
            $state = Read-State
            $state.Mode = "shutdown_scheduled"
            $state.ShutdownScheduledAt = (Get-Date).AddSeconds($Delay).ToString("o")
            $state.LastTicketPath = (Resolve-Path -LiteralPath $Ticket).Path
            $state.LastError = $null
            Save-State $state
            Write-Json ([ordered]@{ ok = $true; status = "shutdown_scheduled"; shutdown_in_seconds = $Delay; force = [bool]$config.ForceShutdown; cancel_command = "abort"; ticket = $ticketResult })
        }
        "shutdown-probe" {
            & shutdown.exe /s /f /t 600 /d p:0:0 /c "Nihongo Coach permission probe"
            if ($LASTEXITCODE -ne 0) { Stop-WithError "shutdown_probe_schedule_failed" "Unable to schedule probe" 11 }
            & shutdown.exe /a
            if ($LASTEXITCODE -ne 0) { Stop-WithError "shutdown_probe_abort_failed" "Unable to abort probe" 12 }
            Write-Json ([ordered]@{ ok = $true; status = "shutdown_permission_verified"; scheduled_seconds = 600; aborted = $true })
        }
        "abort" {
            $savedErrorAction = $ErrorActionPreference
            $ErrorActionPreference = "SilentlyContinue"
            & shutdown.exe /a 2>$null
            $code = $LASTEXITCODE
            $ErrorActionPreference = $savedErrorAction
            $state = Read-State
            $state.ShutdownScheduledAt = $null
            $state.Mode = if (Test-ProcessAlive $state.GuardPid) { "prepared" } else { "idle" }
            $state.LastError = if ($code -eq 0) { $null } else { "no_shutdown_was_pending" }
            Save-State $state
            Write-Json ([ordered]@{ ok = ($code -eq 0); status = if ($code -eq 0) { "shutdown_aborted" } else { "nothing_to_abort" }; exit_code = $code })
            if ($code -ne 0) { exit 6 }
        }
        "release" {
            try {
                $eventHandle = [Threading.EventWaitHandle]::OpenExisting($GuardStopEventName)
                [void]$eventHandle.Set()
                $eventHandle.Dispose()
            } catch [Threading.WaitHandleCannotBeOpenedException] {}
            $state = Read-State
            $state.Mode = "idle"; $state.GuardPid = $null; $state.LockScheduledAt = $null; $state.DisplayOffScheduledAt = $null; $state.LastError = $null
            Save-State $state
            Write-Json ([ordered]@{ ok = $true; status = "released" })
        }
        "cleanup" {
            if ($ProcessId -le 0) { Stop-WithError "pid_required" "cleanup requires -ProcessId N" 2 }
            $target = Get-Process -Id $ProcessId -ErrorAction Stop
            $protected = Get-ProtectedNames $config
            if ($protected.Contains($target.ProcessName) -or $target.Id -eq $PID) { Stop-WithError "protected_process" "Refusing to stop protected process: $($target.ProcessName)" 7 }
            if ($target.SessionId -ne (Get-Process -Id $PID).SessionId) { Stop-WithError "foreign_session" "Refusing to stop a process from another session" 7 }
            $targetName = $target.ProcessName
            if ($CleanupMode -eq "graceful") {
                if ($target.MainWindowHandle -eq [IntPtr]::Zero -or -not $target.CloseMainWindow()) { Stop-WithError "graceful_close_unavailable" "No closeable main window" 8 }
                if (-not $target.WaitForExit([int]$config.GracefulCloseTimeoutSeconds * 1000)) { Stop-WithError "graceful_close_timeout" "Process did not exit before timeout" 8 }
            } else {
                $target.Kill()
                if (-not $target.WaitForExit([int]$config.ForceCloseTimeoutSeconds * 1000)) { Stop-WithError "force_close_timeout" "Process did not exit before timeout" 8 }
            }
            Write-Json ([ordered]@{ ok = $true; status = "process_closed"; pid = $ProcessId; name = $targetName; mode = $CleanupMode })
        }
        "__guard" {
            $createdNew = $false
            $mutex = New-Object Threading.Mutex($true, $GuardMutexName, [ref]$createdNew)
            if (-not $createdNew) { exit 0 }
            $stopEvent = New-Object Threading.EventWaitHandle($false, [Threading.EventResetMode]::ManualReset, $GuardStopEventName)
            if ([NihongoCoachNative]::SetThreadExecutionState([NihongoCoachNative]::ES_CONTINUOUS -bor [NihongoCoachNative]::ES_SYSTEM_REQUIRED) -eq 0) { throw "SetThreadExecutionState failed" }
            $state = Read-State
            $state.GuardPid = $PID; $state.Mode = "prepared"; $state.LastError = $null
            Save-State $state
            [void]$stopEvent.WaitOne()
            [void][NihongoCoachNative]::SetThreadExecutionState([NihongoCoachNative]::ES_CONTINUOUS)
            $state = Read-State
            $state.GuardPid = $null
            if ($null -eq $state.ShutdownScheduledAt) { $state.Mode = "idle" }
            Save-State $state
            $stopEvent.Dispose(); $mutex.Dispose()
        }
        "__lock-display" {
            Start-Sleep -Seconds $LockDelay
            $locked = [NihongoCoachNative]::LockWorkStation()
            Start-Sleep -Seconds ([Math]::Max(1, $DisplayDelay - $LockDelay))
            $messageResult = [IntPtr]::Zero
            $monitorResult = [NihongoCoachNative]::SendMessageTimeout(
                [NihongoCoachNative]::HWND_BROADCAST,
                [NihongoCoachNative]::WM_SYSCOMMAND,
                [IntPtr][NihongoCoachNative]::SC_MONITORPOWER,
                [IntPtr]2,
                [NihongoCoachNative]::SMTO_ABORTIFHUNG,
                2000,
                [ref]$messageResult)
            $state = Read-State
            $state.Mode = if ($locked) { "locked_remote" } else { "prepare_failed" }
            $state.LastError = if (-not $locked) { "LockWorkStation failed" } elseif ($monitorResult -eq [IntPtr]::Zero) { "Display power-off signal failed" } else { $null }
            Save-State $state
            if (-not $locked) { exit 10 }
        }
    }
} catch {
    Stop-WithError "unhandled_error" $_.Exception.Message 1 $_.ScriptStackTrace
}
