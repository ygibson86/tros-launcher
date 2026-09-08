fn main() {
    // Заставляем cargo пересобирать фронтенд (index.html, app.js, style.css)
    // при любом изменении этих файлов: tauri-build не объявляет зависимость
    // от frontendDist, и без этого в exe попадает устаревшая версия интерфейса.
    println!("cargo:rerun-if-changed=../src");
    tauri_build::build()
}
