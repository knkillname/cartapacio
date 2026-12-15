use std::env;
use std::process::Command;

fn main() {
    for path in ["assets/cartapacio.gresource.xml", "assets/app-icon.svg"] {
        println!("cargo:rerun-if-changed={path}");
    }
    let out_dir = env::var("OUT_DIR").expect("OUT_DIR is set by Cargo");
    let target = format!("{out_dir}/cartapacio.gresource");
    let status = Command::new("glib-compile-resources")
        .arg("--sourcedir=assets")
        .arg("--target")
        .arg(&target)
        .arg("assets/cartapacio.gresource.xml")
        .status()
        .expect("glib-compile-resources is available");
    assert!(status.success(), "glib-compile-resources failed");
}
