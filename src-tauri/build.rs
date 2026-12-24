fn main() {
    // The program carries the app's icon: rebuild when the icons change too.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
