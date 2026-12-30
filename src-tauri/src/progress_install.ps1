<#
.SYNOPSIS
    Запуск установщика из сетевой папки с видимым прогрессом копирования.

.DESCRIPTION
    Проблема: когда кнопка лаунчера делает `start "" "\\server\share\app.msi"`,
    Windows передаёт файл установщику, а тот сначала КОПИРУЕТ пакет локально
    (MSI — в C:\Windows\Installer, EXE — во временную папку).

    При пакете 318 МБ и сетевой скорости ~2 МБ/с это ~2,5 минуты, в течение
    которых на экране НЕ ПРОИСХОДИТ НИЧЕГО. Пользователь считает, что кнопка
    не работает, и жмёт её ещё раз (иногда — несколько).

    Решение: копируем пакет сами, показывая окно с полосой прогресса, скоростью
    и оставшимся временем. Затем запускаем установщик на локальной копии —
    он стартует мгновенно, потому что файл уже на диске.

.PARAMETER Package
    Путь к установщику. Может быть относительным (от папки лаунчера) или полным.

.PARAMETER AppName
    Название для заголовка окна.

.PARAMETER Arguments
    Дополнительные аргументы для установщика.

.PARAMETER KeepCache
    Не удалять локальную копию после запуска.

.EXAMPLE
    Install-WithProgress.ps1 -Package "soft\vkworkspace.msi" -AppName "VK WorkSpace"

.EXAMPLE
    Install-WithProgress.ps1 -Package "soft\CloudSetupFull.exe" -AppName "VK Облако" -Arguments "/S"
#>
param(
    [Parameter(Mandatory = $true)][string]$Package,
    [string]$AppName = 'Приложение',
    [string]$Arguments = '',
    # Папка лаунчера. Передаётся из бинарника явно: при запуске через
    # `-File <temp>.ps1` переменной $LDIR нет (её ставит только .bat-обёртка),
    # а $PSScriptRoot указывает на %TEMP%, где лежит распакованный скрипт.
    [string]$BaseDir = '',
    [switch]$KeepCache,
    # Для тестов: только скопировать, не запускать установщик
    [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

# ---------- Папка лаунчера ----------
if ($BaseDir -and (Test-Path -LiteralPath $BaseDir)) {
    $baseDir = $BaseDir
} elseif ($LDIR -and (Test-Path -LiteralPath $LDIR)) {
    $baseDir = $LDIR
} elseif ($PSScriptRoot) {
    $baseDir = Split-Path -Parent $PSScriptRoot
} else {
    $baseDir = (Get-Location).Path
}

$src = if ([System.IO.Path]::IsPathRooted($Package)) { $Package } else { Join-Path $baseDir $Package }

if (-not (Test-Path -LiteralPath $src)) {
    [System.Windows.Forms.MessageBox]::Show(
        "Не найден установочный пакет:`n`n$src", $AppName, 'OK', 'Error') | Out-Null
    exit 1
}

$srcInfo = Get-Item -LiteralPath $src
$srcLen = $srcInfo.Length
$srcMB = [math]::Round($srcLen / 1MB, 1)
$isMsi = $srcInfo.Extension -ieq '.msi'

# ---------- Кэш ----------
$cacheDir = Join-Path $env:LOCALAPPDATA 'TROS-Cache'
if (-not (Test-Path -LiteralPath $cacheDir)) {
    New-Item -ItemType Directory -Path $cacheDir -Force | Out-Null
}
$dst = Join-Path $cacheDir $srcInfo.Name

$needCopy = $true
if (Test-Path -LiteralPath $dst) {
    if ((Get-Item -LiteralPath $dst).Length -eq $srcLen) { $needCopy = $false }
}

# ================= ОКНО =================
$form = New-Object System.Windows.Forms.Form
$form.Text = "Установка: $AppName"
$form.ClientSize = New-Object System.Drawing.Size(500, 200)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.TopMost = $true
$form.BackColor = [System.Drawing.Color]::FromArgb(24, 24, 27)
$form.ForeColor = [System.Drawing.Color]::FromArgb(232, 232, 234)
$form.Font = New-Object System.Drawing.Font('Segoe UI', 9)

$lblTitle = New-Object System.Windows.Forms.Label
$lblTitle.Text = "Подготовка установки $AppName"
$lblTitle.Font = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)
$lblTitle.Location = New-Object System.Drawing.Point(20, 16)
$lblTitle.Size = New-Object System.Drawing.Size(460, 24)
$lblTitle.ForeColor = [System.Drawing.Color]::FromArgb(146, 132, 255)
$form.Controls.Add($lblTitle)

$lblHint = New-Object System.Windows.Forms.Label
$lblHint.Text = 'Копирование установочного пакета с сервера на компьютер'
$lblHint.Location = New-Object System.Drawing.Point(20, 44)
$lblHint.Size = New-Object System.Drawing.Size(460, 20)
$lblHint.ForeColor = [System.Drawing.Color]::FromArgb(139, 139, 147)
$form.Controls.Add($lblHint)

$bar = New-Object System.Windows.Forms.ProgressBar
$bar.Location = New-Object System.Drawing.Point(20, 72)
$bar.Size = New-Object System.Drawing.Size(460, 22)
$bar.Minimum = 0
$bar.Maximum = 1000
$form.Controls.Add($bar)

$lblStatus = New-Object System.Windows.Forms.Label
$lblStatus.Text = 'Подключение к серверу…'
$lblStatus.Location = New-Object System.Drawing.Point(20, 102)
$lblStatus.Size = New-Object System.Drawing.Size(460, 20)
$form.Controls.Add($lblStatus)

$lblDetail = New-Object System.Windows.Forms.Label
$lblDetail.Text = "$srcMB МБ · подготовка"
$lblDetail.Location = New-Object System.Drawing.Point(20, 124)
$lblDetail.Size = New-Object System.Drawing.Size(460, 20)
$lblDetail.ForeColor = [System.Drawing.Color]::FromArgb(139, 139, 147)
$form.Controls.Add($lblDetail)

$btnCancel = New-Object System.Windows.Forms.Button
$btnCancel.Text = 'Отмена'
$btnCancel.Size = New-Object System.Drawing.Size(100, 30)
$btnCancel.Location = New-Object System.Drawing.Point(380, 155)
$btnCancel.FlatStyle = 'Flat'
$btnCancel.BackColor = [System.Drawing.Color]::FromArgb(32, 32, 36)
$btnCancel.ForeColor = [System.Drawing.Color]::FromArgb(232, 232, 234)
$form.Controls.Add($btnCancel)
$form.AcceptButton = $null
$form.CancelButton = $btnCancel

$script:cancelled = $false
$btnCancel.Add_Click({ $script:cancelled = $true; $btnCancel.Enabled = $false; $btnCancel.Text = 'Отмена…' })

$form.Show()
$form.Refresh()
[System.Windows.Forms.Application]::DoEvents()

# ================= КОПИРОВАНИЕ =================
$copyError = $null
$sw = [System.Diagnostics.Stopwatch]::StartNew()

try {
    if (-not $needCopy) {
        $bar.Value = 1000
        $lblStatus.Text = 'Пакет уже скопирован ранее'
        $lblDetail.Text = "$srcMB МБ · используется локальная копия"
        $form.Refresh(); [System.Windows.Forms.Application]::DoEvents()
        Start-Sleep -Milliseconds 400
    } else {
        if (Test-Path -LiteralPath $dst) { Remove-Item -LiteralPath $dst -Force -ErrorAction SilentlyContinue }

        $in = [System.IO.File]::OpenRead($src)
        $out = [System.IO.File]::Create($dst)
        $buf = New-Object byte[] (1MB)
        $done = 0L
        $sw.Restart()
        $lastUi = 0

        try {
            while (($read = $in.Read($buf, 0, $buf.Length)) -gt 0) {
                if ($script:cancelled) { throw [System.OperationCanceledException]::new('Отменено пользователем') }
                $out.Write($buf, 0, $read)
                $done += $read

                if (($sw.ElapsedMilliseconds - $lastUi) -ge 100 -or $done -ge $srcLen) {
                    $lastUi = $sw.ElapsedMilliseconds
                    $pct = if ($srcLen -gt 0) { [int](1000 * $done / $srcLen) } else { 0 }
                    $bar.Value = [Math]::Min(1000, [Math]::Max(0, $pct))

                    $sec = [Math]::Max(0.001, $sw.Elapsed.TotalSeconds)
                    $doneMB = $done / 1MB
                    $speed = $doneMB / $sec
                    $leftMB = ($srcLen - $done) / 1MB

                    $lblStatus.Text = "Скопировано {0:N0} из {1:N0} МБ  ({2}%)" -f $doneMB, $srcMB, [int]($pct / 10)
                    if ($speed -gt 0.05) {
                        $eta = $leftMB / $speed
                        $etaTxt = if ($eta -ge 60) { "{0:N0} мин {1:N0} с" -f [Math]::Floor($eta / 60), ($eta % 60) } else { "{0:N0} с" -f $eta }
                        $lblDetail.Text = "{0:N1} МБ/с · осталось ~{1}" -f $speed, $etaTxt
                    } else {
                        $lblDetail.Text = 'определение скорости…'
                    }

                    $form.Refresh(); [System.Windows.Forms.Application]::DoEvents()
                }
            }
        } finally {
            $in.Close(); $out.Close()
        }

        $sw.Stop()
        $bar.Value = 1000
        $lblStatus.Text = "Готово · {0:N0} МБ за {1:N0} с" -f $srcMB, $sw.Elapsed.TotalSeconds
        $lblDetail.Text = 'Запуск установщика…'
        $form.Refresh(); [System.Windows.Forms.Application]::DoEvents()
    }
} catch [System.OperationCanceledException] {
    $form.Close(); $form.Dispose()
    if (Test-Path -LiteralPath $dst) { Remove-Item -LiteralPath $dst -Force -ErrorAction SilentlyContinue }
    exit 0
} catch {
    $copyError = $_.Exception.GetBaseException().Message
}

if ($copyError) {
    $form.Close(); $form.Dispose()
    [System.Windows.Forms.MessageBox]::Show(
        "Не удалось скопировать установочный пакет:`n`n$copyError`n`nИсточник: $src",
        $AppName, 'OK', 'Error') | Out-Null
    exit 1
}

# ================= ЗАПУСК =================
if (-not $NoLaunch) {
    try {
        if ($isMsi) {
            $a = @('/i', "`"$dst`"")
            if ($Arguments) { $a += $Arguments }
            Start-Process -FilePath 'msiexec.exe' -ArgumentList $a -ErrorAction Stop
        } else {
            $a = @("`"$dst`"")
            if ($Arguments) { $a += $Arguments }
            Start-Process -FilePath $dst -ArgumentList $a -ErrorAction Stop
        }
        Start-Sleep -Milliseconds 600
    } catch {
        $form.Close(); $form.Dispose()
        [System.Windows.Forms.MessageBox]::Show(
            "Не удалось запустить установщик:`n`n$($_.Exception.GetBaseException().Message)",
            $AppName, 'OK', 'Error') | Out-Null
        exit 1
    }
}

$form.Close()
$form.Dispose()

# ---------- Уборка кэша ----------
if (-not $KeepCache -and -not $NoLaunch) {
    Start-Job -ScriptBlock {
        param($p, $msi)
        Start-Sleep -Seconds 120
        Remove-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue
        # у msiexec свой кэш в C:\Windows\Installer — его не трогаем
    } -ArgumentList $dst, $isMsi | Out-Null
}

exit 0
