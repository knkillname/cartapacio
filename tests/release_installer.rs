//! Integration checks for release archive layout and the local installer.

use std::fs;
use std::os::unix::fs::{PermissionsExt, symlink};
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
        self.install_with_env(prefix, home, extra_args, &[])
    }

    fn install_with_env(
        &self,
        prefix: Option<&Path>,
        home: &Path,
        extra_args: &[&str],
        environment: &[(&str, &str)],
    ) -> Output {
        let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("install.sh");
        let mut command = Command::new("bash");
        command
            .arg(script)
            .args(["--no-modify-path", "--no-install-deps"])
            .args(extra_args)
            .env("HOME", home)
            .env_remove("CARTAPACIO_VERSION")
            .env_remove("LANGUAGE")
            .env_remove("LC_ALL")
            .env_remove("LC_MESSAGES")
            .env(
                "CARTAPACIO_DOWNLOAD_BASE",
                format!("file://{}", self.root.display()),
            );
        for (key, value) in environment {
            command.env(key, value);
        }
        if let Some(prefix) = prefix {
            command.arg("--prefix").arg(prefix);
        }
        command.output().expect("run installer")
    }

    fn install_locale_assets(&self, locales: &[&str]) {
        let destination = self.root.join("compiled-locale");
        let compiled = Command::new("bash")
            .arg(Path::new(env!("CARGO_MANIFEST_DIR")).join("scripts/i18n.sh"))
            .args(["compile"])
            .arg(&destination)
            .current_dir(env!("CARGO_MANIFEST_DIR"))
            .output()
            .expect("compile locale catalogs");
        assert!(
            compiled.status.success(),
            "compile failed: {}",
            output_text(&compiled)
        );
        for locale in locales {
            let source = destination.join(locale).join("LC_MESSAGES/cartapacio.mo");
            let target = self.root.join(format!("cartapacio-locale-{locale}.mo"));
            fs::copy(&source, &target).unwrap_or_else(|error| {
                panic!(
                    "copy locale asset {} to {}: {error}",
                    source.display(),
                    target.display()
                )
            });
        }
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

const LOCALIZED_INSTALLER_CASES: &[(&str, &str, &str, &str, &str, &str)] = &[
    (
        "es",
        "Instala Cartapacio desde una versión de GitHub.",
        "Descargando Cartapacio (latest)...",
        "Cartapacio se instaló correctamente.",
        "Actualizando Cartapacio en %1$s...",
        "Cartapacio se actualizó correctamente.",
    ),
    (
        "fr",
        "Installe Cartapacio depuis une version GitHub.",
        "Téléchargement de Cartapacio (latest)...",
        "Cartapacio a été installé avec succès.",
        "Mise à jour de Cartapacio dans %1$s...",
        "Cartapacio a été mis à jour avec succès.",
    ),
    (
        "de",
        "Cartapacio aus einem GitHub-Release installieren.",
        "Cartapacio (latest) wird heruntergeladen...",
        "Cartapacio wurde erfolgreich installiert.",
        "Cartapacio in %1$s wird aktualisiert...",
        "Cartapacio wurde erfolgreich aktualisiert.",
    ),
    (
        "pt_BR",
        "Instale o Cartapacio a partir de uma versão do GitHub.",
        "Baixando o Cartapacio (latest)...",
        "Cartapacio instalado com sucesso.",
        "Atualizando o Cartapacio em %1$s...",
        "Cartapacio atualizado com sucesso.",
    ),
    (
        "it",
        "Installa Cartapacio da una release di GitHub.",
        "Download di Cartapacio (latest)...",
        "Cartapacio installato correttamente.",
        "Aggiornamento di Cartapacio in %1$s...",
        "Cartapacio aggiornato correttamente.",
    ),
];

fn find_in_path(name: &str, path: &std::ffi::OsStr) -> Option<PathBuf> {
    std::env::split_paths(path)
        .map(|directory| directory.join(name))
        .find(|candidate| candidate.is_file())
}

fn restricted_path_without_gettext(root: &Path) -> PathBuf {
    let bin = root.join("bin-no-gettext");
    fs::create_dir_all(&bin).expect("create restricted bin");
    let parent_path = std::env::var_os("PATH").expect("PATH is set");
    for name in [
        "bash",
        "uname",
        "curl",
        "wget",
        "tar",
        "gzip",
        "sha256sum",
        "shasum",
        "mktemp",
        "rm",
        "mkdir",
        "find",
        "install",
        "mv",
        "chmod",
        "dirname",
        "grep",
        "id",
        "ldconfig",
        "touch",
        "cat",
        "tr",
        "env",
    ] {
        if let Some(source) = find_in_path(name, &parent_path) {
            let target = bin.join(name);
            if !target.exists() {
                symlink(source, target).expect("link required command");
            }
        }
    }
    assert!(!bin.join("gettext").exists(), "gettext must be absent");
    bin
}

#[test]
fn installer_localizes_help_install_and_update_output_for_shipped_locales() {
    let sandbox = Sandbox::new("localized");
    let home = sandbox.root.join("home");
    fs::create_dir_all(&home).expect("create home");
    sandbox.write_release("localized-release", &[("es", "es-catalog")]);
    sandbox.install_locale_assets(&["es", "fr", "de", "pt_BR", "it"]);

    for (locale, help_line, progress_line, success_line, update_progress, update_success) in
        LOCALIZED_INSTALLER_CASES
    {
        let environment = [("LANGUAGE", *locale), ("LANG", "en_US.UTF-8")];
        let help = sandbox.install_with_env(None, &home, &["--help"], &environment);
        assert!(
            help.status.success(),
            "localized help failed for {locale}: {}",
            output_text(&help)
        );
        let help_text = output_text(&help);
        assert!(
            help_text.contains(help_line),
            "help for {locale} must be translated: {help_text}"
        );
        assert!(
            !help_text.contains("Install Cartapacio from a GitHub release."),
            "help for {locale} must not remain English: {help_text}"
        );

        let prefix = sandbox.root.join(format!("prefix-{locale}"));
        let installed = sandbox.install_with_env(Some(&prefix), &home, &[], &environment);
        assert!(
            installed.status.success(),
            "localized install failed for {locale}: {}",
            output_text(&installed)
        );
        let install_text = output_text(&installed);
        assert!(
            install_text.contains(progress_line),
            "progress for {locale} must be translated: {install_text}"
        );
        assert!(
            install_text.contains(success_line),
            "success message for {locale} must be translated: {install_text}"
        );
        assert!(
            !install_text.contains("Cartapacio installed successfully."),
            "install result for {locale} must not remain English: {install_text}"
        );
        assert!(prefix.join("bin/cartapacio").is_file());

        let reinstalled = sandbox.install_with_env(Some(&prefix), &home, &[], &environment);
        assert!(
            reinstalled.status.success(),
            "localized update failed for {locale}: {}",
            output_text(&reinstalled)
        );
        let update_text = output_text(&reinstalled);
        let expected_update_progress =
            update_progress.replace("%1$s", &prefix.display().to_string());
        assert!(
            update_text.contains(&expected_update_progress),
            "update progress for {locale} must be translated: {update_text}"
        );
        assert!(
            update_text.contains(update_success),
            "update success for {locale} must be translated: {update_text}"
        );
        assert!(
            !update_text.contains("Cartapacio updated successfully."),
            "update result for {locale} must not remain English: {update_text}"
        );
    }
}

#[test]
fn installer_localizes_option_and_preflight_diagnostics() {
    let sandbox = Sandbox::new("localized-diagnostics");
    let home = sandbox.root.join("home");
    fs::create_dir_all(&home).expect("create home");
    sandbox.write_release("localized-release", &[]);
    sandbox.install_locale_assets(&["es"]);
    let environment = [("LANGUAGE", "es"), ("LANG", "en_US.UTF-8")];

    let unknown = sandbox.install_with_env(None, &home, &["--unknown-option"], &environment);
    assert!(!unknown.status.success(), "unknown option must fail");
    let unknown_text = output_text(&unknown);
    assert!(
        unknown_text.contains(
            "Error: opción desconocida: --unknown-option (ejecuta --help para ver el uso)"
        ),
        "unknown option error must be translated: {unknown_text}"
    );
    assert!(
        !unknown_text.contains("Error: unknown option"),
        "unknown option error must not remain English: {unknown_text}"
    );

    let missing_version = sandbox.install_with_env(None, &home, &["--version"], &environment);
    assert!(
        !missing_version.status.success(),
        "missing version must fail"
    );
    let missing_version_text = output_text(&missing_version);
    assert!(
        missing_version_text.contains("Error: --version requiere un valor"),
        "missing version error must be translated: {missing_version_text}"
    );

    let empty_prefix = sandbox.install_with_env(None, &home, &["--prefix="], &environment);
    assert!(!empty_prefix.status.success(), "empty prefix must fail");
    let empty_prefix_text = output_text(&empty_prefix);
    assert!(
        empty_prefix_text.contains("Error: --prefix no puede estar vacío"),
        "empty prefix error must be translated: {empty_prefix_text}"
    );
}

#[test]
fn installer_resolves_regional_portuguese_and_base_language_fallbacks() {
    let sandbox = Sandbox::new("regional");
    let home = sandbox.root.join("home");
    fs::create_dir_all(&home).expect("create home");
    sandbox.write_release("regional-release", &[]);
    sandbox.install_locale_assets(&["pt_BR", "fr"]);

    let portuguese_prefix = sandbox.root.join("prefix-pt");
    let portuguese = sandbox.install_with_env(
        Some(&portuguese_prefix),
        &home,
        &[],
        &[("LANGUAGE", "pt-BR"), ("LANG", "C.UTF-8")],
    );
    assert!(
        portuguese.status.success(),
        "regional pt_BR install failed: {}",
        output_text(&portuguese)
    );
    let portuguese_text = output_text(&portuguese);
    assert!(
        portuguese_text.contains("Cartapacio instalado com sucesso."),
        "pt-BR must resolve to pt_BR catalog: {portuguese_text}"
    );

    let french_prefix = sandbox.root.join("prefix-fr");
    let french = sandbox.install_with_env(
        Some(&french_prefix),
        &home,
        &[],
        &[("LANGUAGE", "fr_CA"), ("LANG", "en_US.UTF-8")],
    );
    assert!(
        french.status.success(),
        "base-language fallback install failed: {}",
        output_text(&french)
    );
    let french_text = output_text(&french);
    assert!(
        french_text.contains("Cartapacio a été installé avec succès."),
        "fr_CA must fall back to the fr catalog: {french_text}"
    );
}

#[test]
fn installer_falls_back_silently_for_unsupported_missing_or_invalid_catalogs() {
    let sandbox = Sandbox::new("fallback");
    let home = sandbox.root.join("home");
    fs::create_dir_all(&home).expect("create home");
    sandbox.write_release("fallback-release", &[]);

    for (label, locale, asset_contents) in [
        ("missing", "es", None),
        ("unsupported", "xx", None),
        ("invalid", "es", Some("not a compiled catalog")),
    ] {
        if let Some(contents) = asset_contents {
            fs::write(
                sandbox.root.join(format!("cartapacio-locale-{locale}.mo")),
                contents,
            )
            .expect("write invalid locale asset");
        }
        let prefix = sandbox.root.join(format!("prefix-{label}"));
        let installed = sandbox.install_with_env(
            Some(&prefix),
            &home,
            &[],
            &[("LANGUAGE", locale), ("LANG", "en_US.UTF-8")],
        );
        assert!(
            installed.status.success(),
            "{label} fallback install failed: {}",
            output_text(&installed)
        );
        let text = output_text(&installed);
        assert!(
            text.contains("Cartapacio installed successfully."),
            "{label} fallback must remain English: {text}"
        );
        assert!(
            !text.contains("localization") && !text.contains("locale"),
            "{label} fallback must be silent: {text}"
        );
    }
}

#[test]
fn installer_falls_back_when_gettext_is_unavailable() {
    let sandbox = Sandbox::new("no-gettext");
    let home = sandbox.root.join("home");
    fs::create_dir_all(&home).expect("create home");
    sandbox.write_release("no-gettext-release", &[]);
    sandbox.install_locale_assets(&["es"]);
    let restricted_bin = restricted_path_without_gettext(&sandbox.root);
    let prefix = sandbox.root.join("prefix");
    let installed = sandbox.install_with_env(
        Some(&prefix),
        &home,
        &[],
        &[
            ("LANGUAGE", "es"),
            ("LANG", "en_US.UTF-8"),
            ("PATH", restricted_bin.to_str().expect("utf-8 path")),
        ],
    );
    assert!(
        installed.status.success(),
        "install without gettext failed: {}",
        output_text(&installed)
    );
    let text = output_text(&installed);
    assert!(
        text.contains("Cartapacio installed successfully."),
        "missing gettext must fall back to English: {text}"
    );
    assert!(prefix.join("bin/cartapacio").is_file());
}

#[test]
fn localized_installer_preserves_existing_files_on_failure() {
    let sandbox = Sandbox::new("localized-failure");
    let home = sandbox.root.join("home");
    fs::create_dir_all(&home).expect("create home");
    sandbox.write_release("localized-one", &[("es", "es-catalog")]);
    sandbox.install_locale_assets(&["es"]);
    let prefix = sandbox.root.join("prefix");
    let environment = [("LANGUAGE", "es"), ("LANG", "en_US.UTF-8")];

    let installed = sandbox.install_with_env(Some(&prefix), &home, &[], &environment);
    assert!(
        installed.status.success(),
        "localized install failed: {}",
        output_text(&installed)
    );
    let binary = prefix.join("bin/cartapacio");
    let desktop = prefix.join("share/applications/io.github.cartapacio.Cartapacio.desktop");
    let icon = prefix.join("share/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg");
    let locale_catalog = prefix.join("share/locale/es/LC_MESSAGES/cartapacio.mo");
    let binary_before = fs::read(&binary).expect("snapshot binary");
    let desktop_before = fs::read(&desktop).expect("snapshot desktop");
    let icon_before = fs::read(&icon).expect("snapshot icon");
    let locale_before = fs::read(&locale_catalog).expect("snapshot locale catalog");

    sandbox.corrupt_checksum();
    let failed = sandbox.install_with_env(Some(&prefix), &home, &[], &environment);
    assert!(!failed.status.success(), "bad checksum must fail");
    let failed_text = output_text(&failed);
    assert!(
        failed_text.contains("Error: la verificación de la suma falló."),
        "localized failure must be translated: {failed_text}"
    );
    assert_eq!(
        fs::read(&binary).expect("binary after failure"),
        binary_before
    );
    assert_eq!(
        fs::read(&desktop).expect("desktop after failure"),
        desktop_before
    );
    assert_eq!(fs::read(&icon).expect("icon after failure"), icon_before);
    assert_eq!(
        fs::read(&locale_catalog).expect("locale after failure"),
        locale_before
    );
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
