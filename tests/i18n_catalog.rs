//! Isolated subprocess check for compiled gettext catalog loading.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};

use cartapacio::capabilities::descriptor_for;
use cartapacio::i18n::{self, t, tf, tnf};
use cartapacio::notebook::config::{ConfigDiagnostic, ConfigProblem};
use cartapacio::notebook::page_display_title;

static NEXT_ID: AtomicU64 = AtomicU64::new(0);

struct Fixture {
    root: PathBuf,
}

impl Fixture {
    fn new() -> Self {
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let root =
            std::env::temp_dir().join(format!("cartapacio-i18n-test-{}-{id}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).expect("create i18n test fixture");
        Self { root }
    }

    fn write_po(&self) -> PathBuf {
        let po = self.root.join("es.po");
        fs::write(
            &po,
            concat!(
                "msgid \"\"\n",
                "msgstr \"\"\n",
                "\"Content-Type: text/plain; charset=UTF-8\\n\"\n",
                "\"Language: es\\n\"\n",
                "\"Plural-Forms: nplurals=2; plural=(n != 1);\\n\"\n",
                "\n",
                "msgid \"Preferences\"\n",
                "msgstr \"Preferencias\"\n",
                "\n",
                "msgid \"Open %1$s\"\n",
                "msgstr \"Abrir %1$s\"\n",
                "\n",
                "msgid \"Table of Contents\"\n",
                "msgstr \"Índice\"\n",
                "\n",
                "msgid \"%1$s (and 1 more)\"\n",
                "msgid_plural \"%1$s (and %2$d more)\"\n",
                "msgstr[0] \"%1$s (y 1 más)\"\n",
                "msgstr[1] \"%1$s (y %2$d más)\"\n",
                "\n",
                "msgid \"Untitled\"\n",
                "msgstr \"Sin título\"\n",
                "\n",
                "msgid \"Unnamed Page %1$d\"\n",
                "msgstr \"Página sin nombre %1$d\"\n",
                "\n",
                "msgid \"Notebook configuration: invalid `%1$s`: expected a string path\"\n",
                "msgstr \"Configuración del cuaderno: `%1$s` no es válido: se esperaba una ruta de texto\"\n",
            ),
        )
        .expect("write temporary po");
        po
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

#[test]
fn catalog_loads_translated_messages_in_isolated_process() {
    let fixture = Fixture::new();
    let po = fixture.write_po();
    let locale_dir = fixture.root.join("locale");
    let mo = locale_dir.join("es/LC_MESSAGES/cartapacio.mo");
    fs::create_dir_all(mo.parent().expect("mo parent")).expect("create locale dirs");
    let status = Command::new("msgfmt")
        .args(["--check", "-o"])
        .arg(&mo)
        .arg(&po)
        .status()
        .expect("msgfmt is available in the development environment");
    assert!(status.success(), "temporary catalog compiles");

    let executable = std::env::current_exe().expect("current test binary");
    let output = Command::new(executable)
        .args([
            "--exact",
            "catalog_child_process",
            "--nocapture",
            "--test-threads=1",
        ])
        .env("CARTAPACIO_LOCALEDIR", &locale_dir)
        .env("CARTAPACIO_CATALOG_CHILD", "1")
        .env("LANGUAGE", "es")
        .env("LANG", "es_ES.UTF-8")
        .env_remove("LC_ALL")
        .env_remove("LC_MESSAGES")
        .env("GSK_RENDERER", "cairo")
        .output()
        .expect("spawn catalog child test");
    assert!(
        output.status.success(),
        "child failed:\nstdout: {}\nstderr: {}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    assert!(
        !Path::new("po")
            .read_dir()
            .expect("po directory")
            .any(|entry| {
                entry.is_ok_and(|item| item.path().extension().is_some_and(|ext| ext == "mo"))
            }),
        "no compiled catalog is written into the repository"
    );
}

#[test]
fn spanish_catalog_is_complete_and_loads_in_isolated_process() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let catalog = root.join("po/es/LC_MESSAGES/cartapacio.po");
    let template = root.join("po/cartapacio.pot");
    let comparison = Command::new("msgcmp")
        .args(["--no-fuzzy-matching", "--use-untranslated"])
        .arg(&catalog)
        .arg(&template)
        .output()
        .expect("msgcmp is available in the development environment");
    assert!(
        comparison.status.success(),
        "Spanish catalog must translate every template message:\nstdout: {}\nstderr: {}",
        String::from_utf8_lossy(&comparison.stdout),
        String::from_utf8_lossy(&comparison.stderr)
    );

    let fixture = Fixture::new();
    let locale_dir = fixture.root.join("locale");
    let compiled = Command::new("bash")
        .arg(root.join("scripts/i18n.sh"))
        .args(["compile"])
        .arg(&locale_dir)
        .current_dir(root)
        .output()
        .expect("run catalog compilation");
    assert!(
        compiled.status.success(),
        "catalog compilation failed:\nstdout: {}\nstderr: {}",
        String::from_utf8_lossy(&compiled.stdout),
        String::from_utf8_lossy(&compiled.stderr)
    );

    let desktop = fixture.root.join("cartapacio.desktop");
    let generated = Command::new("bash")
        .arg(root.join("scripts/i18n.sh"))
        .args(["desktop"])
        .arg(&desktop)
        .current_dir(root)
        .output()
        .expect("generate localized desktop entry");
    assert!(
        generated.status.success(),
        "desktop generation failed:\nstdout: {}\nstderr: {}",
        String::from_utf8_lossy(&generated.stdout),
        String::from_utf8_lossy(&generated.stderr)
    );
    let desktop_contents = fs::read_to_string(&desktop).expect("read generated desktop entry");
    assert!(desktop_contents.contains("Name[es]=Cartapacio"));
    assert!(desktop_contents.contains("Comment[es]=Cuaderno Markdown local y tranquilo"));
    assert!(desktop_contents.contains("Keywords[es]=notas;markdown;cuaderno;diario;"));
    assert!(desktop_contents.contains("Exec=cartapacio"));

    let executable = std::env::current_exe().expect("current test binary");
    let output = Command::new(executable)
        .args([
            "--exact",
            "spanish_catalog_child_process",
            "--nocapture",
            "--test-threads=1",
        ])
        .env("CARTAPACIO_LOCALEDIR", &locale_dir)
        .env("CARTAPACIO_SPANISH_CHILD", "1")
        .env("LANGUAGE", "es")
        .env("LANG", "es_ES.UTF-8")
        .env_remove("LC_ALL")
        .env_remove("LC_MESSAGES")
        .env("GSK_RENDERER", "cairo")
        .output()
        .expect("spawn Spanish catalog child test");
    assert!(
        output.status.success(),
        "child failed:\nstdout: {}\nstderr: {}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
}

#[test]
fn spanish_catalog_child_process() {
    if std::env::var_os("CARTAPACIO_SPANISH_CHILD").is_none() {
        return;
    }
    gtk4::init().expect("GTK init sets the process locale from the environment");
    i18n::init();
    assert_eq!(t("Edit"), "Editar");
    assert_eq!(t("Table of Contents"), "Índice");
    assert_eq!(t("Untitled"), "Sin título");
    assert_eq!(
        tf("Open %1$s from %2$s", &[&"home.md", &"Propiedades"]),
        "Abrir home.md desde Propiedades"
    );
    assert_eq!(
        tf(
            "%1$s %2$d, %3$d, %4$s",
            &[&"diciembre", &17, &2026, &"tiene entrada"],
        ),
        "17 de diciembre de 2026, tiene entrada"
    );
    assert_eq!(
        tnf(
            "%1$s (and 1 more)",
            "%1$s (and %2$d more)",
            2,
            &[&"aviso", &2],
        ),
        "aviso (y 2 más)"
    );
    let descriptor = descriptor_for("toc").expect("toc descriptor");
    assert_eq!(descriptor.label, "Índice");
    assert_eq!(
        page_display_title("", Path::new("unnamed-page-2")),
        "Página sin nombre 2"
    );
    let diagnostic = ConfigDiagnostic {
        key: "initial_page".to_owned(),
        problem: ConfigProblem::ExpectedStringPath,
    };
    assert_eq!(
        diagnostic.message(),
        "Configuración del cuaderno: `initial_page` no es válido: se esperaba una ruta de texto"
    );
    assert_eq!(t("Couldn’t open page"), "No se pudo abrir la página");
}

#[test]
fn catalog_child_process() {
    if std::env::var_os("CARTAPACIO_CATALOG_CHILD").is_none() {
        return;
    }
    gtk4::init().expect("GTK init sets the process locale from the environment");
    i18n::init();
    assert_eq!(t("Preferences"), "Preferencias");
    assert_eq!(t("Untranslated fallback"), "Untranslated fallback");
    assert_eq!(tf("Open %1$s", &[&"home.md"]), "Abrir home.md");
    assert_eq!(
        tnf(
            "%1$s (and 1 more)",
            "%1$s (and %2$d more)",
            1,
            &[&"warning", &1],
        ),
        "warning (y 1 más)"
    );
    assert_eq!(
        tnf(
            "%1$s (and 1 more)",
            "%1$s (and %2$d more)",
            2,
            &[&"warning", &2],
        ),
        "warning (y 2 más)"
    );
    let descriptor = descriptor_for("toc").expect("toc descriptor");
    assert_eq!(descriptor.label, "Índice");
    assert_eq!(t("Untitled"), "Sin título");
    assert_eq!(
        page_display_title("", Path::new("unnamed-page-2")),
        "Página sin nombre 2"
    );
    assert_eq!(page_display_title("", Path::new("")), "Sin título");
    let diagnostic = ConfigDiagnostic {
        key: "initial_page".to_owned(),
        problem: ConfigProblem::ExpectedStringPath,
    };
    assert_eq!(
        diagnostic.message(),
        "Configuración del cuaderno: `initial_page` no es válido: se esperaba una ruta de texto"
    );
}
