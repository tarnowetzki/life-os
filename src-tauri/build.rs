fn main() {
    println!("cargo:rerun-if-env-changed=LIFEOS_RELEASES");
    tauri_build::build()
}
