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

    fn write_pot_and_script(&self) {
        self.copy_repo("scripts/i18n.sh");
        self.copy_repo("po/cartapacio.pot");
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

const VALID_PO: &str = "msgid \"\"\n\
msgstr \"\"\n\
\"Content-Type: text/plain; charset=UTF-8\\n\"\n\
\"Language: es\\n\"\n\
\"Plural-Forms: nplurals=2; plural=(n != 1);\\n\"\n\
\n\
msgid \"Hello from test\"\n\
msgstr \"Hola desde la prueba\"\n";

#[test]
fn check_rejects_invalid_catalogs_and_missing_inventory_entries() {
    let sandbox = Sandbox::new("check-failures");
    sandbox.write_pot_and_script();
    sandbox.write_desktop_template();
    sandbox.write(
        "po/es/LC_MESSAGES/bad.po",
        "msgid \"Broken\"\nmsgstr \"unterminated\n",
    );

    let invalid = sandbox.run_script(&["check"]);
    assert!(!invalid.status.success(), "malformed catalog must fail");
    let invalid_output = Sandbox::output_text(&invalid);
    assert!(
        invalid_output.contains("bad.po"),
        "offending catalog must be reported: {invalid_output}"
    );

    fs::remove_file(sandbox.path("po/es/LC_MESSAGES/bad.po")).expect("remove malformed catalog");
    sandbox.write("POTFILES", "src/missing.rs\n");
    let missing = sandbox.run_script(&["check"]);
    assert!(
        !missing.status.success(),
        "missing inventory entry must fail"
    );
    let missing_output = Sandbox::output_text(&missing);
    assert!(
        missing_output.contains("src/missing.rs"),
        "missing inventory entry must be reported: {missing_output}"
    );
}

#[test]
fn extract_and_compile_keep_compiled_catalogs_out_of_sources() {
    let sandbox = Sandbox::new("extract-compile");
    sandbox.write_pot_and_script();
    sandbox.write(
        "Cargo.toml",
        "[package]\nname = \"cartapacio\"\nversion = \"0.3.0\"\n",
    );
    sandbox.write("POTFILES", "src/sample.rs\n");
    sandbox.write(
        "src/sample.rs",
        "fn sample() { let _ = t(\"Hello from test\"); }\n",
    );

    let extracted = sandbox.run_script(&["extract"]);
    assert!(
        extracted.status.success(),
        "extract failed: {}",
        Sandbox::output_text(&extracted)
    );
    let template = fs::read_to_string(sandbox.path("po/cartapacio.pot")).expect("read template");
    assert!(template.contains("msgid \"Hello from test\""));

    sandbox.write("po/es/LC_MESSAGES/cartapacio.po", VALID_PO);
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
    assert_eq!(
        sandbox.compiled_catalogs(),
        vec![expected],
        "compiled catalogs must stay inside the requested output directory"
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
    assert!(contents.contains("Exec=cartapacio"));
}
