//! Integration checks for gettext catalog tooling and source-only rules.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use std::sync::atomic::{AtomicU64, Ordering};

static NEXT_ID: AtomicU64 = AtomicU64::new(0);

/// Temporary repository-shaped sandbox for running the catalog script.
struct Sandbox {
    root: PathBuf,
}

impl Sandbox {
    fn new(label: &str) -> Self {
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let root = std::env::temp_dir().join(format!(
            "cartapacio-i18n-tooling-{label}-{}-{id}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).expect("create tooling sandbox");
        Self { root }
    }

    fn path(&self, relative: &str) -> PathBuf {
        self.root.join(relative)
    }

    fn write(&self, relative: &str, contents: &str) {
        let path = self.path(relative);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).expect("create sandbox parent directory");
        }
        fs::write(path, contents).expect("write sandbox file");
    }

    fn copy_repo(&self, relative: &str) {
        let source = Path::new(env!("CARGO_MANIFEST_DIR")).join(relative);
        let destination = self.path(relative);
        if let Some(parent) = destination.parent() {
            fs::create_dir_all(parent).expect("create copied file parent");
        }
        fs::copy(source, destination).expect("copy repository file into sandbox");
    }

    fn write_desktop_template(&self) {
        self.write(
            "packaging/io.github.cartapacio.Cartapacio.desktop.in",
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=Cartapacio\n\
             Comment=Calm, local-first Markdown notebook\n\
             Exec=cartapacio\n\
             Keywords=notes;markdown;notebook;journal;\n",
        );
        self.write(
            "POTFILES",
            "packaging/io.github.cartapacio.Cartapacio.desktop.in\n",
        );
    }

    fn write_tooling_project(&self) {
        self.copy_repo("scripts/i18n.sh");
        self.write(
            "Cargo.toml",
            "[package]\nname = \"cartapacio\"\nversion = \"0.3.0\"\n",
        );
        self.write_desktop_template();
        self.write(
            "POTFILES",
            "src/sample.rs\n\
             packaging/io.github.cartapacio.Cartapacio.desktop.in\n\
             install.sh\n",
        );
        self.write(
            "src/sample.rs",
            "fn sample() { let _ = t(\"Hello from test\"); }\n",
        );
        self.write(
            "install.sh",
            "#!/usr/bin/env bash\n\
             translate() { printf '%s' \"$1\"; }\n\
             translate \"Installer ready\"\n",
        );
        self.write("po/LINGUAS", "es\n");
        let extracted = self.run_script(&["extract"]);
        assert!(
            extracted.status.success(),
            "extract failed: {}",
            Self::output_text(&extracted)
        );
    }

    fn write_valid_spanish_catalog(&self) {
        self.write("po/es/LC_MESSAGES/cartapacio.po", &valid_po("es"));
    }

    fn run_script(&self, args: &[&str]) -> Output {
        Command::new("bash")
            .arg(self.path("scripts/i18n.sh"))
            .args(args)
            .current_dir(&self.root)
            .output()
            .expect("run i18n script")
    }

    fn output_text(output: &Output) -> String {
        format!(
            "{}{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        )
    }

    fn compiled_catalogs(&self) -> Vec<PathBuf> {
        let mut catalogs = Vec::new();
        collect_mo_files(&self.root, &mut catalogs);
        catalogs.sort();
        catalogs
    }
}

impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn collect_mo_files(directory: &Path, catalogs: &mut Vec<PathBuf>) {
    for entry in fs::read_dir(directory).expect("read sandbox directory") {
        let entry = entry.expect("read sandbox entry");
        let path = entry.path();
        if path.is_dir() {
            collect_mo_files(&path, catalogs);
        } else if path.extension().is_some_and(|extension| extension == "mo") {
            catalogs.push(path);
        }
    }
}

fn valid_po(locale: &str) -> String {
    format!(
        "msgid \"\"\n\
         msgstr \"\"\n\
         \"Content-Type: text/plain; charset=UTF-8\\n\"\n\
         \"Language: {locale}\\n\"\n\
         \"Plural-Forms: nplurals=2; plural=(n != 1);\\n\"\n\
         \n\
         msgid \"Hello from test\"\n\
         msgstr \"Hola desde la prueba\"\n\
         \n\
         msgid \"Cartapacio\"\n\
         msgstr \"Cartapacio\"\n\
         \n\
         msgid \"Calm, local-first Markdown notebook\"\n\
         msgstr \"Cuaderno Markdown local y tranquilo\"\n\
         \n\
         msgid \"notes;markdown;notebook;journal;\"\n\
         msgstr \"notas;markdown;cuaderno;diario;\"\n\
         \n\
         msgid \"Installer ready\"\n\
         msgstr \"Instalador listo\"\n"
    )
}

fn assert_failure_mentions(output: &Output, label: &str, needle: &str) {
    assert!(!output.status.success(), "{label} must fail");
    let text = Sandbox::output_text(output);
    assert!(
        text.contains(needle),
        "{label} must report `{needle}`: {text}"
    );
}

#[test]
fn check_rejects_invalid_catalogs_and_missing_inventory_entries() {
    let sandbox = Sandbox::new("check-failures");
    sandbox.write_tooling_project();
    sandbox.write_valid_spanish_catalog();
    sandbox.write(
        "po/es/LC_MESSAGES/bad.po",
        "msgid \"Broken\"\nmsgstr \"unterminated\n",
    );

    let invalid = sandbox.run_script(&["check"]);
    assert_failure_mentions(&invalid, "malformed catalog", "bad.po");

    fs::remove_file(sandbox.path("po/es/LC_MESSAGES/bad.po")).expect("remove malformed catalog");
    let valid = sandbox.run_script(&["check"]);
    assert!(
        valid.status.success(),
        "valid project must pass check: {}",
        Sandbox::output_text(&valid)
    );

    sandbox.write("POTFILES", "src/missing.rs\n");
    let missing = sandbox.run_script(&["check"]);
    assert_failure_mentions(&missing, "missing inventory entry", "src/missing.rs");
}

#[test]
fn check_requires_installer_and_desktop_template_in_potfiles() {
    let cases = [
        (
            "missing-installer",
            "src/sample.rs\npackaging/io.github.cartapacio.Cartapacio.desktop.in\n",
            "install.sh",
        ),
        (
            "missing-desktop",
            "src/sample.rs\ninstall.sh\n",
            "packaging/io.github.cartapacio.Cartapacio.desktop.in",
        ),
    ];
    for (label, potfiles, expected) in cases {
        let sandbox = Sandbox::new(&format!("inventory-{label}"));
        sandbox.write_tooling_project();
        sandbox.write_valid_spanish_catalog();
        sandbox.write("POTFILES", potfiles);
        let output = sandbox.run_script(&["check"]);
        assert_failure_mentions(&output, label, expected);
    }
}

#[test]
fn check_rejects_stale_templates() {
    let sandbox = Sandbox::new("stale-template");
    sandbox.write_tooling_project();
    sandbox.write_valid_spanish_catalog();

    sandbox.write(
        "src/sample.rs",
        "fn sample() { let _ = t(\"Changed message\"); }\n",
    );
    let stale = sandbox.run_script(&["check"]);
    assert_failure_mentions(&stale, "stale template", "stale");
}

#[test]
fn check_rejects_invalid_catalog_headers() {
    let cases = [
        (
            "missing-language",
            valid_po("es").replace("\"Language: es\\n\"\n", ""),
            "Language",
        ),
        (
            "mismatched-language",
            valid_po("fr"),
            "does not match locale",
        ),
        (
            "wrong-charset",
            valid_po("es").replace("charset=UTF-8", "charset=ISO-8859-1"),
            "UTF-8",
        ),
        (
            "missing-content-type",
            valid_po("es").replace("\"Content-Type: text/plain; charset=UTF-8\\n\"\n", ""),
            "UTF-8",
        ),
        (
            "missing-plural-forms",
            valid_po("es").replace("\"Plural-Forms: nplurals=2; plural=(n != 1);\\n\"\n", ""),
            "Plural-Forms",
        ),
        (
            "invalid-plural-forms",
            valid_po("es").replace(
                "Plural-Forms: nplurals=2; plural=(n != 1);",
                "Plural-Forms: nplurals=2; plural=(n % );",
            ),
            "Plural-Forms",
        ),
    ];

    for (label, catalog, expected) in cases {
        let sandbox = Sandbox::new(&format!("header-{label}"));
        sandbox.write_tooling_project();
        sandbox.write("po/es/LC_MESSAGES/cartapacio.po", &catalog);
        let output = sandbox.run_script(&["check"]);
        assert_failure_mentions(&output, label, expected);
    }
}

#[test]
fn check_rejects_incomplete_and_fuzzy_shipped_catalogs() {
    let incomplete = Sandbox::new("incomplete-shipped");
    incomplete.write_tooling_project();
    incomplete.write(
        "po/es/LC_MESSAGES/cartapacio.po",
        &valid_po("es").replace("Hola desde la prueba", ""),
    );
    let output = incomplete.run_script(&["check"]);
    assert_failure_mentions(&output, "untranslated shipped catalog", "incomplete");

    let fuzzy = Sandbox::new("fuzzy-shipped");
    fuzzy.write_tooling_project();
    fuzzy.write(
        "po/es/LC_MESSAGES/cartapacio.po",
        &valid_po("es").replace(
            "msgid \"Hello from test\"",
            "#, fuzzy\nmsgid \"Hello from test\"",
        ),
    );
    let output = fuzzy.run_script(&["check"]);
    assert_failure_mentions(&output, "fuzzy shipped catalog", "incomplete");
}

#[test]
fn check_rejects_wrong_plural_message_shape() {
    let sandbox = Sandbox::new("wrong-plural-shape");
    sandbox.write_tooling_project();
    let catalog = format!(
        "{}\n\
         msgid \"%1$s item\"\n\
         msgid_plural \"%1$s items\"\n\
         msgstr[0] \"%1$s cosa\"\n\
         msgstr[1] \"%1$s cosas\"\n",
        valid_po("es").replace(
            "Plural-Forms: nplurals=2; plural=(n != 1);",
            "Plural-Forms: nplurals=3; plural=(n == 1 ? 0 : n == 2 ? 1 : 2);",
        )
    );
    sandbox.write("po/es/LC_MESSAGES/cartapacio.po", &catalog);
    let output = sandbox.run_script(&["check"]);
    assert_failure_mentions(&output, "wrong plural message shape", "cartapacio.po");
}

#[test]
fn extract_and_compile_keep_compiled_catalogs_out_of_sources() {
    let sandbox = Sandbox::new("extract-compile");
    sandbox.write_tooling_project();
    sandbox.write_valid_spanish_catalog();
    sandbox.write(
        "po/fr/LC_MESSAGES/cartapacio.po",
        &valid_po("fr").replace("Hola desde la prueba", ""),
    );

    let template = fs::read_to_string(sandbox.path("po/cartapacio.pot")).expect("read template");
    assert!(template.contains("msgid \"Hello from test\""));

    let output = sandbox.path("out/locale");
    let compiled = Command::new("bash")
        .arg(sandbox.path("scripts/i18n.sh"))
        .args(["compile"])
        .arg(&output)
        .current_dir(&sandbox.root)
        .output()
        .expect("run compile");
    assert!(
        compiled.status.success(),
        "compile failed: {}",
        Sandbox::output_text(&compiled)
    );
    let expected = output.join("es/LC_MESSAGES/cartapacio.mo");
    assert!(expected.is_file(), "compiled catalog must exist");
    assert!(
        !output.join("fr/LC_MESSAGES/cartapacio.mo").exists(),
        "unlisted work-in-progress catalogs must not be compiled"
    );
    assert_eq!(
        sandbox.compiled_catalogs(),
        vec![expected],
        "compiled catalogs must stay inside the requested output directory"
    );

    let check = sandbox.run_script(&["check"]);
    assert!(
        check.status.success(),
        "partial unlisted catalog must remain valid: {}",
        Sandbox::output_text(&check)
    );
}

#[test]
fn desktop_generation_keeps_english_values_and_adds_translations() {
    let sandbox = Sandbox::new("desktop");
    sandbox.copy_repo("scripts/i18n.sh");
    sandbox.write_desktop_template();
    sandbox.write("po/LINGUAS", "es\n");
    sandbox.write(
        "po/es/LC_MESSAGES/cartapacio.po",
        "msgid \"\"\n\
         msgstr \"\"\n\
         \"Content-Type: text/plain; charset=UTF-8\\n\"\n\
         \"Language: es\\n\"\n\
         \"Plural-Forms: nplurals=2; plural=(n != 1);\\n\"\n\
         \n\
         msgid \"Cartapacio\"\n\
         msgstr \"Cuaderno\"\n\
         \n\
         msgid \"Calm, local-first Markdown notebook\"\n\
         msgstr \"Cuaderno Markdown local y tranquilo\"\n\
         \n\
         msgid \"notes;markdown;notebook;journal;\"\n\
         msgstr \"notas;markdown;cuaderno;diario;\"\n",
    );
    sandbox.write(
        "po/fr/LC_MESSAGES/cartapacio.po",
        "msgid \"\"\n\
         msgstr \"\"\n\
         \"Content-Type: text/plain; charset=UTF-8\\n\"\n\
         \"Language: fr\\n\"\n\
         \"Plural-Forms: nplurals=2; plural=(n > 1);\\n\"\n\
         \n\
         msgid \"Cartapacio\"\n\
         msgstr \"Carnet\"\n",
    );
    let desktop = sandbox.path("target/io.github.cartapacio.Cartapacio.desktop");
    let generated = Command::new("bash")
        .arg(sandbox.path("scripts/i18n.sh"))
        .args(["desktop"])
        .arg(&desktop)
        .current_dir(&sandbox.root)
        .output()
        .expect("generate desktop entry");
    assert!(
        generated.status.success(),
        "desktop generation failed: {}",
        Sandbox::output_text(&generated)
    );
    let contents = fs::read_to_string(desktop).expect("read generated desktop entry");
    assert!(contents.contains("Name=Cartapacio"));
    assert!(contents.contains("Comment=Calm, local-first Markdown notebook"));
    assert!(contents.contains("Keywords=notes;markdown;notebook;journal;"));
    assert!(contents.contains("Name[es]=Cuaderno"));
    assert!(contents.contains("Comment[es]=Cuaderno Markdown local y tranquilo"));
    assert!(contents.contains("Keywords[es]=notas;markdown;cuaderno;diario;"));
    assert!(!contents.contains("Name[fr]"));
    assert!(contents.contains("Exec=cartapacio"));
}

#[test]
fn extract_discovers_shell_installer_messages() {
    let sandbox = Sandbox::new("shell-extract");
    sandbox.copy_repo("scripts/i18n.sh");
    sandbox.write(
        "Cargo.toml",
        "[package]\nname = \"cartapacio\"\nversion = \"0.3.0\"\n",
    );
    sandbox.write("POTFILES", "src/sample.rs\ninstall.sh\n");
    sandbox.write(
        "src/sample.rs",
        "fn sample() { let _ = t(\"Hello from test\"); }\n",
    );
    sandbox.write(
        "install.sh",
        "#!/usr/bin/env bash\n\
         translate() { printf '%s' \"$1\"; }\n\
         translate_format() { printf '%s' \"$1\"; }\n\
         translate \"Installer message\"\n\
         translate_format \"Installer %1\\$s\" \"value\"\n",
    );
    let extracted = sandbox.run_script(&["extract"]);
    assert!(
        extracted.status.success(),
        "shell extraction failed: {}",
        Sandbox::output_text(&extracted)
    );
    let template = fs::read_to_string(sandbox.path("po/cartapacio.pot")).expect("read template");
    assert!(template.contains("msgid \"Installer message\""));
    assert!(template.contains("msgid \"Installer %1$s\""));
    assert!(template.contains("#, sh-format"));
}

#[test]
fn check_rejects_tracked_compiled_catalogs_and_generated_desktop_entries() {
    let sandbox = Sandbox::new("source-only");
    sandbox.write_tooling_project();
    sandbox.write_valid_spanish_catalog();
    let status = Command::new("git")
        .arg("init")
        .current_dir(&sandbox.root)
        .status()
        .expect("initialize sandbox git repository");
    assert!(status.success(), "git init must succeed");

    sandbox.write("po/es/LC_MESSAGES/cartapacio.mo", "compiled");
    let status = Command::new("git")
        .args(["add", "-f", "po/es/LC_MESSAGES/cartapacio.mo"])
        .current_dir(&sandbox.root)
        .status()
        .expect("stage compiled catalog");
    assert!(status.success(), "git add must succeed");
    let tracked_mo = sandbox.run_script(&["check"]);
    assert_failure_mentions(&tracked_mo, "tracked .mo catalog", "cartapacio.mo");
    fs::remove_file(sandbox.path("po/es/LC_MESSAGES/cartapacio.mo"))
        .expect("remove compiled catalog");

    sandbox.write("packaging/generated.desktop", "[Desktop Entry]\n");
    let status = Command::new("git")
        .args(["add", "-f", "packaging/generated.desktop"])
        .current_dir(&sandbox.root)
        .status()
        .expect("stage generated desktop entry");
    assert!(status.success(), "git add must succeed");
    let tracked_desktop = sandbox.run_script(&["check"]);
    assert_failure_mentions(
        &tracked_desktop,
        "tracked generated desktop entry",
        "generated.desktop",
    );
}
