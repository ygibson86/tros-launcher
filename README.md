# Tros Launcher

Портативный лаунчер для Windows на Tauri 2 (Rust + WebView2): группы кнопок для запуска программ, скриптов и команд. Конфигурация — в `config.json` рядом с `launcher.exe`.

![Главный экран](docs/screenshots/main-screen.png)

## Возможности

- Запуск `.exe`, `.bat/.cmd` и PowerShell-скриптов; консольный режим с паузой.
- Запуск от администратора (UAC) и копирование установщиков с сетевой шары с окном прогресса (`progress`).
- Режим редактирования с паролем: drag & drop плиток и групп, дублирование, отмена удаления.
- Редактор кнопки с предпросмотром плитки и выбором эмодзи.
- Тёмная и светлая темы.
- Поиск по всем группам с подсветкой совпадений: `Ctrl+F` или `/`, `Esc` — сброс, `Enter` — первый результат.
- Окно «О компьютере»: имя ПК, сетевые интерфейсы, IP/MAC, копирование в буфер.
- Экспорт/импорт конфигурации; резервная копия сохраняется в `bak\config.json.bak`.

![Редактор кнопки](docs/screenshots/editor-dialog.png)

## Сборка

Нужны: Windows 10/11 x64, Rust (MSVC), VS Build Tools с C++, WebView2 Runtime, Tauri CLI 2.

```powershell
git clone https://github.com/ygibson86/tros-launcher.git
cd tros-launcher
cargo tauri build
```

Результат: `src-tauri/target/release/launcher.exe` (и NSIS-установщик в `bundle/nsis/`).

## Конфигурация

`config.json` создаётся при первом запуске рядом с `launcher.exe`; пример — `config.example.json`.

- `password_hash` — SHA-256 пароля (пусто — без пароля)
- `app_name`, `app_logo`, `theme` (`dark`/`light`), `minimize_on_launch`
- `groups[].buttons[]`: `name`, `command`, `comment`, `icon`, `console`, `powershell`, `admin`, `progress`, `action` (`sysinfo` — окно «О компьютере»)

## Использование

Слева — группы и поиск, справа — плитки. Кнопка-замок внизу слева включает режим редактирования: появляются добавление/удаление групп и кнопок, перемещение и плашка «Готово». Настройки (название, логотип, тема, пароль, экспорт/импорт) доступны в режиме редактирования.

## Лицензия

MIT.
