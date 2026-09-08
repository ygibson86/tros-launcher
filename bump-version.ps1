# Поднимает минорную версию лаунчера на 0.1 (например 1.3.0 -> 1.4.0)
# в tauri.conf.json и Cargo.toml. Запускать ПЕРЕД сборкой новой версии:
#   powershell -ExecutionPolicy Bypass -File bump-version.ps1
# Можно задать версию вручную: bump-version.ps1 -Set 2.0.0
param(
  [string]$Set
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$confPath = Join-Path $root "src-tauri\tauri.conf.json"
$cargoPath = Join-Path $root "src-tauri\Cargo.toml"

$confText = Get-Content $confPath -Raw -Encoding UTF8
if ($confText -notmatch '"version"\s*:\s*"(\d+)\.(\d+)\.(\d+)"') {
  throw "Не найдена версия в tauri.conf.json"
}
$old = "{0}.{1}.{2}" -f $Matches[1], $Matches[2], $Matches[3]

if ($Set) {
  if ($Set -notmatch '^\d+\.\d+\.\d+$') { throw "Формат версии: X.Y.Z (получено: '$Set')" }
  $new = $Set
} else {
  $new = "{0}.{1}.0" -f [int]$Matches[1], ([int]$Matches[2] + 1)
}

$confRe = [regex]::new('"version"\s*:\s*"[^"]+"')
$confText = $confRe.Replace($confText, ('"version": "' + $new + '"'), 1)
[System.IO.File]::WriteAllText($confPath, $confText, (New-Object System.Text.UTF8Encoding($false)))

$cargoText = Get-Content $cargoPath -Raw -Encoding UTF8
$cargoRe = [regex]::new('(?m)^version\s*=\s*"[^"]+"')
$cargoText = $cargoRe.Replace($cargoText, ('version = "' + $new + '"'), 1)
[System.IO.File]::WriteAllText($cargoPath, $cargoText, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "Версия обновлена: $old -> $new"
