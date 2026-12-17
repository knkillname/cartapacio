//! Integration checks for release archive layout and the local installer.

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use std::sync::atomic::{AtomicU64, Ordering};

static NEXT_ID: AtomicU64 = AtomicU64::new(0);

fn release_arch() -> &'static str {
    match std::env::consts::ARCH {
        "x86_64" | "amd64" => "x86_64",
        "aarch64" | "arm64" => "aarch64",
        other => panic!("unsupported test architecture {other}"),
    }
}

/// Temporary local release server and install prefix.
struct Sandbox {
    root: PathBuf,
    archive_name: String,
}

impl Sandbox {
    fn new(label: &str) -> Self {
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let root = std::env::temp_dir().join(format!(
            "cartapacio-installer-{label}-{}-{id}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).expect("create installer sandbox");
        Self {
            root,
            archive_name: format!("cartapacio-linux-{}.tar.gz", release_arch()),
        }
    }

    /// Rebuilds the local release archive with the requested marker and locale.
    fn write_release(&self, marker: &str, locales: &[(&str, &str)]) {
        let package = format!("cartapacio-0.3.0-linux-{}", release_arch());
        let package_dir = self.root.join(&package);
        let _ = fs::remove_dir_all(&package_dir);
        fs::create_dir_all(&package_dir).expect("create package directory");

        let binary = package_dir.join("cartapacio");
        fs::write(&binary, format!("#!/bin/sh\n# {marker}\nexit 0\n")).expect("write fake binary");
        fs::set_permissions(&binary, fs::Permissions::from_mode(0o755)).expect("mark executable");
        fs::write(
            package_dir.join("io.github.cartapacio.Cartapacio.desktop"),
            format!(
                "[Desktop Entry]\nType=Application\nName=Cartapacio\nComment={marker}\nExec=cartapacio\nIcon=io.github.cartapacio.Cartapacio\n"
            ),
        )
        .expect("write desktop entry");
        fs::write(
            package_dir.join("io.github.cartapacio.Cartapacio.svg"),
            "<svg xmlns=\"http://www.w3.org/2000/svg\"/>\n",
        )
        .expect("write icon");
        fs::write(package_dir.join("LICENSE"), "MIT\n").expect("write license");
        for (locale, contents) in locales {
            let mo = package_dir
                .join("share/locale")
                .join(locale)
                .join("LC_MESSAGES/cartapacio.mo");
            fs::create_dir_all(mo.parent().expect("locale parent")).expect("create locale dirs");
            fs::write(mo, contents).expect("write locale catalog");
        }

        let archive = self.root.join(&self.archive_name);
        let _ = fs::remove_file(&archive);
        let status = Command::new("tar")
            .args(["-czf"])
            .arg(&archive)
            .arg("-C")
            .arg(&self.root)
            .arg(&package)
            .status()
            .expect("run tar");
        assert!(status.success(), "create release archive");

        let checksum = Command::new("sha256sum")
            .arg(&self.archive_name)
            .current_dir(&self.root)
            .output()
            .expect("run sha256sum");
        assert!(checksum.status.success(), "compute release checksum");
        fs::write(
            self.root.join(format!("{}.sha256", self.archive_name)),
            checksum.stdout,
        )
        .expect("write checksum file");
    }

    fn corrupt_checksum(&self) {
        fs::write(
            self.root.join(format!("{}.sha256", self.archive_name)),
            "0000000000000000000000000000000000000000000000000000000000000000  release\n",
        )
        .expect("write invalid checksum");
    }

    fn install(&self, prefix: Option<&Path>, home: &Path, extra_args: &[&str]) -> Output {
        let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("install.sh");
        let mut command = Command::new("bash");
        command
            .arg(script)
            .args(["--no-modify-path", "--no-install-deps"])
            .args(extra_args)
            .env("HOME", home)
            .env_remove("CARTAPACIO_VERSION")
            .env(
                "CARTAPACIO_DOWNLOAD_BASE",
                format!("file://{}", self.root.display()),
            );
        if let Some(prefix) = prefix {
            command.arg("--prefix").arg(prefix);
        }
        command.output().expect("run installer")
    }
}

impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn output_text(output: &Output) -> String {
    format!(
        "{}{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    )
}

fn read(path: &Path) -> String {
    fs::read_to_string(path).unwrap_or_else(|error| panic!("read {}: {error}", path.display()))
}

#[test]
fn installer_installs_updates_reinstalls_and_preserves_files_on_failure() {
    let sandbox = Sandbox::new("lifecycle");
    let home = sandbox.root.join("home");
    let prefix = sandbox.root.join("prefix");
    sandbox.write_release("release-one", &[("es", "es-catalog")]);

    let installed = sandbox.install(Some(&prefix), &home, &[]);
    assert!(
        installed.status.success(),
        "install failed: {}",
        output_text(&installed)
    );
    assert!(output_text(&installed).contains("installed successfully"));
    let binary = prefix.join("bin/cartapacio");
    let desktop = prefix.join("share/applications/io.github.cartapacio.Cartapacio.desktop");
    let icon = prefix.join("share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg");
    let es_mo = prefix.join("share/locale/es/LC_MESSAGES/cartapacio.mo");
    assert!(binary.is_file());
    assert!(desktop.is_file());
    assert!(icon.is_file());
    assert_eq!(read(&es_mo), "es-catalog");
    assert!(read(&desktop).contains(&format!("Exec=\"{}\"", binary.display())));
    assert!(read(&binary).contains("release-one"));

    let reinstalled = sandbox.install(Some(&prefix), &home, &[]);
    assert!(
        reinstalled.status.success(),
        "reinstall failed: {}",
        output_text(&reinstalled)
    );
    assert!(output_text(&reinstalled).contains("updated successfully"));
    assert_eq!(read(&es_mo), "es-catalog");

    sandbox.write_release("release-two", &[("fr", "fr-catalog")]);
    let updated = sandbox.install(Some(&prefix), &home, &[]);
    assert!(
        updated.status.success(),
        "update failed: {}",
        output_text(&updated)
    );
    assert!(output_text(&updated).contains("updated successfully"));
    assert!(read(&binary).contains("release-two"));
    assert!(read(&desktop).contains("Comment=release-two"));
    let fr_mo = prefix.join("share/locale/fr/LC_MESSAGES/cartapacio.mo");
    assert_eq!(read(&fr_mo), "fr-catalog");
    assert!(!es_mo.exists(), "stale locale catalogs must be removed");

    let binary_before = fs::read(&binary).expect("snapshot binary");
    let desktop_before = fs::read(&desktop).expect("snapshot desktop");
    let icon_before = fs::read(&icon).expect("snapshot icon");
    let fr_before = fs::read(&fr_mo).expect("snapshot locale");
    sandbox.corrupt_checksum();
    let failed = sandbox.install(Some(&prefix), &home, &[]);
    assert!(!failed.status.success(), "bad checksum must fail");
    assert!(output_text(&failed).contains("Checksum verification failed"));
    assert_eq!(
        fs::read(&binary).expect("binary after failure"),
        binary_before
    );
    assert_eq!(
        fs::read(&desktop).expect("desktop after failure"),
        desktop_before
    );
    assert_eq!(fs::read(&icon).expect("icon after failure"), icon_before);
    assert_eq!(fs::read(&fr_mo).expect("locale after failure"), fr_before);
}

#[test]
fn installer_default_prefix_places_catalogs_in_xdg_data_dirs() {
    let sandbox = Sandbox::new("default-prefix");
    let home = sandbox.root.join("home");
    fs::create_dir_all(&home).expect("create home");
    sandbox.write_release("default-release", &[("es", "es-catalog")]);
    let installed = sandbox.install(None, &home, &[]);
    assert!(
        installed.status.success(),
        "default install failed: {}",
        output_text(&installed)
    );
    assert!(home.join(".local/bin/cartapacio").is_file());
    assert!(
        home.join(".local/share/applications/io.github.cartapacio.Cartapacio.desktop")
            .is_file()
    );
    assert!(
        home.join(".local/share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg")
            .is_file()
    );
    assert_eq!(
        read(&home.join(".local/share/locale/es/LC_MESSAGES/cartapacio.mo")),
        "es-catalog"
    );
}
