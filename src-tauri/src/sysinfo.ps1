<#
.SYNOPSIS
    Собирает минимальные сведения о компьютере и его активных интерфейсах.

.DESCRIPTION
    Вызывается лаунчером для кнопки с action = "sysinfo". Скрипт ничего не
    меняет в системе — только читает.

    Результат печатается в stdout как UTF-8 JSON:
        { hostname: "...", networks: [ { name, type, ip, mac }, ... ] }

    Пока собираем только имя хоста, IP и MAC — этого достаточно для заявок
    в поддержку. Остальные блоки (Windows, аптайм, диски) добавляются сюда же.
#>

$ErrorActionPreference = 'Continue'

# Принудительно UTF-8 на вывод: лаунчер читает stdout как UTF-8,
# иначе кириллица в именах адаптеров превратится в мусор.
try {
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
} catch { }

# ======================= ИНТЕРФЕЙСЫ =======================
# Только активные: без loopback, без «Down», без виртуальных коммутаторов.
$networks = @()

$adapters = @()
try {
    # Физические адаптеры (обычный случай)
    $adapters = @(Get-NetAdapter -Physical -ErrorAction Stop | Where-Object { $_.Status -eq 'Up' })
} catch { }

if ($adapters.Count -eq 0) {
    # Виртуалки и нестандартные конфигурации: берём все поднятые, кроме служебных
    try {
        $adapters = @(Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object {
            $_.Status -eq 'Up' -and
            $_.InterfaceDescription -notmatch 'Loopback|Hyper-V|VMware|VirtualBox|Teredo|ISATAP'
        })
    } catch { }
}

foreach ($a in $adapters) {
    if (-not $a) { continue }

    # IPv4-адрес. Отбрасываем 169.254.x.x — это «нет связи с DHCP»,
    # показывать такой адрес пользователю только путать.
    $ip = ''
    try {
        $addr = Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object { $_.IPAddress -notlike '169.254.*' } |
            Select-Object -First 1
        if ($addr) { $ip = $addr.IPAddress }
    } catch { }

    # Тип подключения — по описанию адаптера
    $type = 'Сеть'
    $desc = "$($a.InterfaceDescription)"
    if ($desc -match 'Wi-?Fi|Wireless|802\.11') { $type = 'Wi-Fi' }
    elseif ($desc -match 'VPN')              { $type = 'VPN' }
    elseif ($desc -match 'Ethernet|GbE|Family Controller|I219|I225') { $type = 'Ethernet' }

    $networks += [ordered]@{
        name = $a.Name
        type = $type
        ip   = $ip
        # MAC в привычном виде: AA:BB:CC:DD:EE:FF
        mac  = ($a.MacAddress -replace '-', ':')
    }
}

# ======================= ВЫВОД =======================
$result = [ordered]@{
    hostname = $env:COMPUTERNAME
    networks = $networks
}

[Console]::Out.Write(($result | ConvertTo-Json -Depth 5 -Compress))
