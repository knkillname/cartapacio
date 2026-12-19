//! Isolated subprocess checks for shipped catalogs, desktop metadata, plurals, and fallbacks.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use std::sync::atomic::{AtomicU64, Ordering};

use cartapacio::capabilities::descriptor_for;
use cartapacio::i18n::{self, t, tf, tnf};
use cartapacio::notebook::page_display_title;

static NEXT_ID: AtomicU64 = AtomicU64::new(0);

struct LocaleExpectation {
    locale: &'static str,
    edit: &'static str,
    toc: &'static str,
    toc_tooltip: &'static str,
    properties: &'static str,
    toc_description: &'static str,
    page_content: &'static str,
    toast_open_page: &'static str,
    untitled: &'static str,
    unnamed_page: &'static str,
    open_from: &'static str,
    plural_one: &'static str,
    plural_many: &'static str,
    desktop_comment: &'static str,
    desktop_keywords: &'static str,
}

const LOCALES: &[LocaleExpectation] = &[
    LocaleExpectation {
        locale: "es",
        edit: "Editar",
        toc: "Índice",
        toc_tooltip: "Índice (F9)",
        properties: "Propiedades",
        toc_description: "Muestra un panel lateral plegable de índice junto a la página",
        page_content: "Contenido de la página",
        toast_open_page: "No se pudo abrir la página",
        untitled: "Sin título",
        unnamed_page: "Página sin nombre 2",
        open_from: "Abrir home.md desde Propiedades",
        plural_one: "aviso (y 1 más)",
        plural_many: "aviso (y 2 más)",
        desktop_comment: "Cuaderno Markdown local y tranquilo",
        desktop_keywords: "notas;markdown;cuaderno;diario;",
    },
    LocaleExpectation {
        locale: "fr",
        edit: "Modifier",
        toc: "Table des matières",
        toc_tooltip: "Table des matières (F9)",
        properties: "Propriétés",
        toc_description: "Affiche un panneau latéral repliable de table des matières à côté de la page",
        page_content: "Contenu de la page",
        toast_open_page: "Impossible d’ouvrir la page",
        untitled: "Sans titre",
        unnamed_page: "Page sans nom 2",
        open_from: "Ouvrir home.md depuis Propriétés",
        plural_one: "aviso (et 1 autre)",
        plural_many: "aviso (et 2 autres)",
        desktop_comment: "Carnet Markdown local et serein",
        desktop_keywords: "notes;markdown;carnet;journal;",
    },
    LocaleExpectation {
        locale: "de",
        edit: "Bearbeiten",
        toc: "Inhaltsverzeichnis",
        toc_tooltip: "Inhaltsverzeichnis (F9)",
        properties: "Eigenschaften",
        toc_description: "Zeigt seitlich neben der Seite ein einklappbares Inhaltsverzeichnis an",
        page_content: "Seiteninhalt",
        toast_open_page: "Seite konnte nicht geöffnet werden",
        untitled: "Ohne Titel",
        unnamed_page: "Unbenannte Seite 2",
        open_from: "home.md von Eigenschaften öffnen",
        plural_one: "aviso (und 1 weiterer)",
        plural_many: "aviso (und 2 weitere)",
        desktop_comment: "Lokales, ruhiges Markdown-Notizbuch",
        desktop_keywords: "notizen;markdown;notizbuch;journal;",
    },
    LocaleExpectation {
        locale: "pt_BR",
        edit: "Editar",
        toc: "Índice",
        toc_tooltip: "Índice (F9)",
        properties: "Propriedades",
        toc_description: "Mostra um painel lateral recolhível de índice ao lado da página",
        page_content: "Conteúdo da página",
        toast_open_page: "Não foi possível abrir a página",
        untitled: "Sem título",
        unnamed_page: "Página sem nome 2",
        open_from: "Abrir home.md de Propriedades",
        plural_one: "aviso (e mais 1)",
        plural_many: "aviso (e mais 2)",
        desktop_comment: "Caderno Markdown local e tranquilo",
        desktop_keywords: "notas;markdown;caderno;diário;",
    },
    LocaleExpectation {
        locale: "it",
        edit: "Modifica",
        toc: "Indice",
        toc_tooltip: "Indice (F9)",
        properties: "Proprietà",
        toc_description: "Mostra un pannello laterale comprimibile con l'indice accanto alla pagina",
        page_content: "Contenuto della pagina",
        toast_open_page: "Impossibile aprire la pagina",
        untitled: "Senza titolo",
        unnamed_page: "Pagina senza nome 2",
        open_from: "Apri home.md da Proprietà",
        plural_one: "aviso (e un altro)",
        plural_many: "aviso (e altri 2)",
        desktop_comment: "Taccuino Markdown locale e tranquillo",
        desktop_keywords: "note;markdown;taccuino;diario;",
    },
];

fn expectation(locale: &str) -> &'static LocaleExpectation {
    LOCALES
        .iter()
        .find(|entry| entry.locale == locale)
        .unwrap_or_else(|| panic!("missing locale expectation for {locale}"))
}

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

    fn compile_po(&self, locale: &str, contents: &str) -> PathBuf {
        let po = self.root.join(format!("{locale}.po"));
        fs::write(&po, contents).expect("write temporary po");
        let locale_dir = self.root.join("locale");
        let mo = locale_dir.join(locale).join("LC_MESSAGES/cartapacio.mo");
        fs::create_dir_all(mo.parent().expect("mo parent")).expect("create locale dirs");
        let status = Command::new("msgfmt")
            .args(["--check", "--check-format", "-o"])
            .arg(&mo)
            .arg(&po)
            .status()
            .expect("msgfmt is available in the development environment");
        assert!(status.success(), "temporary catalog compiles");
        locale_dir
    }

    fn output(args: &[&str]) -> Output {
        Command::new("bash")
            .arg(Path::new(env!("CARGO_MANIFEST_DIR")).join("scripts/i18n.sh"))
            .args(args)
            .current_dir(env!("CARGO_MANIFEST_DIR"))
            .output()
            .expect("run i18n script")
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn output_details(output: &Output) -> String {
    format!(
        "stdout: {}\nstderr: {}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    )
}

fn shipped_locales() -> Vec<String> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    fs::read_to_string(root.join("po/LINGUAS"))
        .expect("read po/LINGUAS")
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .map(str::to_owned)
        .collect()
}

fn assert_no_compiled_catalog_in_sources() {
    fn visit(directory: &Path) {
        for entry in fs::read_dir(directory).expect("read source directory") {
            let path = entry.expect("read source entry").path();
            if path.is_dir() {
                visit(&path);
            } else {
                assert_ne!(
                    path.extension().and_then(|extension| extension.to_str()),
                    Some("mo"),
                    "no compiled catalog is written into the repository: {}",
                    path.display()
                );
            }
        }
    }
    visit(&Path::new(env!("CARGO_MANIFEST_DIR")).join("po"));
}

fn run_child(test_name: &str, locale_dir: Option<&Path>, environment: &[(&str, &str)]) -> Output {
    let executable = std::env::current_exe().expect("current test binary");
    let mut command = Command::new(executable);
    command
        .args(["--exact", test_name, "--nocapture", "--test-threads=1"])
        .env_remove("CARTAPACIO_LOCALEDIR")
        .env_remove("CARTAPACIO_CHILD_LOCALE")
        .env_remove("CARTAPACIO_MULTI_PLURAL_CHILD")
        .env_remove("CARTAPACIO_FALLBACK_CHILD")
        .env_remove("CARTAPACIO_MISSING_CATALOG_CHILD")
        .env_remove("LC_ALL")
        .env_remove("LC_MESSAGES")
        .env("GSK_RENDERER", "cairo");
    if let Some(directory) = locale_dir {
        command.env("CARTAPACIO_LOCALEDIR", directory);
    }
    for (key, value) in environment {
        command.env(key, value);
    }
    command.output().expect("spawn catalog child test")
}

#[test]
fn shipped_catalogs_are_complete_and_load_in_isolated_processes() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let template = root.join("po/cartapacio.pot");
    let locales = shipped_locales();
    for expected in ["es", "fr", "de", "pt_BR", "it"] {
        assert!(
            locales.iter().any(|locale| locale == expected),
            "po/LINGUAS must include {expected}"
        );
    }

    for locale in &locales {
        let catalog = root
            .join("po")
            .join(locale)
            .join("LC_MESSAGES/cartapacio.po");
        let comparison = Command::new("msgcmp")
            .args(["--no-fuzzy-matching"])
            .arg(&catalog)
            .arg(&template)
            .output()
            .expect("msgcmp is available in the development environment");
        assert!(
            comparison.status.success(),
            "catalog {locale} must translate every template message:\n{}",
            output_details(&comparison)
        );
    }

    let fixture = Fixture::new();
    let locale_dir = fixture.root.join("locale");
    let compiled = Fixture::output(&["compile", locale_dir.to_str().expect("utf-8 locale dir")]);
    assert!(
        compiled.status.success(),
        "catalog compilation failed:\n{}",
        output_details(&compiled)
    );

    let desktop = fixture.root.join("cartapacio.desktop");
    let generated = Fixture::output(&["desktop", desktop.to_str().expect("utf-8 desktop path")]);
    assert!(
        generated.status.success(),
        "desktop generation failed:\n{}",
        output_details(&generated)
    );
    let desktop_contents = fs::read_to_string(&desktop).expect("read generated desktop entry");
    assert!(desktop_contents.contains("Name=Cartapacio"));
    assert!(desktop_contents.contains("Comment=Calm, local-first Markdown notebook"));
    assert!(desktop_contents.contains("Keywords=notes;markdown;notebook;journal;"));
    assert!(desktop_contents.contains("Exec=cartapacio"));

    for locale in &locales {
        let expected = expectation(locale);
        assert!(
            locale_dir
                .join(locale)
                .join("LC_MESSAGES/cartapacio.mo")
                .is_file(),
            "compiled catalog for {locale} must exist"
        );
        assert!(desktop_contents.contains(&format!("Name[{locale}]=Cartapacio")));
        assert!(
            desktop_contents.contains(&format!("Comment[{locale}]={}", expected.desktop_comment))
        );
        assert!(
            desktop_contents.contains(&format!("Keywords[{locale}]={}", expected.desktop_keywords))
        );

        let output = run_child(
            "shipped_locale_child_process",
            Some(&locale_dir),
            &[
                ("CARTAPACIO_CHILD_LOCALE", locale.as_str()),
                ("LANGUAGE", locale.as_str()),
                ("LANG", "en_US.utf8"),
            ],
        );
        assert!(
            output.status.success(),
            "child failed for {locale}:\n{}",
            output_details(&output)
        );
    }
    assert_no_compiled_catalog_in_sources();
}

#[test]
fn shipped_locale_child_process() {
    let Ok(locale) = std::env::var("CARTAPACIO_CHILD_LOCALE") else {
        return;
    };
    let expected = expectation(&locale);
    gtk4::init().expect("GTK init sets the process locale from the environment");
    i18n::init();
    assert_eq!(t("Edit"), expected.edit);
    assert_eq!(t("Table of Contents"), expected.toc);
    assert_eq!(t("Table of Contents (F9)"), expected.toc_tooltip);
    assert_eq!(t("Page content"), expected.page_content);
    assert_eq!(t("Couldn’t open page"), expected.toast_open_page);
    assert_eq!(t("Untitled"), expected.untitled);
    let descriptor = descriptor_for("toc").expect("toc descriptor");
    assert_eq!(descriptor.label, expected.toc);
    assert_eq!(descriptor.description, expected.toc_description);
    let properties = t("Properties");
    assert_eq!(properties, expected.properties);
    assert_eq!(
        tf("Open %1$s from %2$s", &[&"home.md", &properties]),
        expected.open_from
    );
    assert_eq!(
        page_display_title("", Path::new("unnamed-page-2")),
        expected.unnamed_page
    );
    assert_eq!(
        tnf(
            "%1$s (and 1 more)",
            "%1$s (and %2$d more)",
            1,
            &[&"aviso", &1],
        ),
        expected.plural_one
    );
    assert_eq!(
        tnf(
            "%1$s (and 1 more)",
            "%1$s (and %2$d more)",
            2,
            &[&"aviso", &2],
        ),
        expected.plural_many
    );
    if locale == "fr" {
        assert_eq!(
            tnf(
                "%1$s (and 1 more)",
                "%1$s (and %2$d more)",
                0,
                &[&"aviso", &0],
            ),
            expected.plural_one,
            "French plural rule (n > 1) uses the singular form for zero"
        );
    }
}

#[test]
fn multi_category_plural_catalog_loads_in_isolated_process() {
    let fixture = Fixture::new();
    let locale_dir = fixture.compile_po(
        "ru",
        "msgid \"\"\n\
         msgstr \"\"\n\
         \"Content-Type: text/plain; charset=UTF-8\\n\"\n\
         \"Language: ru\\n\"\n\
         \"Plural-Forms: nplurals=3; plural=(n%10==1 && n%100!=11 ? 0 : n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20) ? 1 : 2);\\n\"\n\
         \n\
         msgid \"%1$s item\"\n\
         msgid_plural \"%1$s items\"\n\
         msgstr[0] \"%1$s форма 0\"\n\
         msgstr[1] \"%1$s форма 1\"\n\
         msgstr[2] \"%1$s форма 2\"\n",
    );
    let output = run_child(
        "multi_plural_child_process",
        Some(&locale_dir),
        &[
            ("CARTAPACIO_MULTI_PLURAL_CHILD", "1"),
            ("LANGUAGE", "ru"),
            ("LANG", "en_US.utf8"),
        ],
    );
    assert!(
        output.status.success(),
        "multi-category plural child failed:\n{}",
        output_details(&output)
    );
}

#[test]
fn multi_plural_child_process() {
    if std::env::var_os("CARTAPACIO_MULTI_PLURAL_CHILD").is_none() {
        return;
    }
    gtk4::init().expect("GTK init sets the process locale from the environment");
    i18n::init();
    for (count, expected) in [
        (1, "aviso форма 0"),
        (2, "aviso форма 1"),
        (5, "aviso форма 2"),
    ] {
        assert_eq!(
            tnf("%1$s item", "%1$s items", count, &[&"aviso", &count],),
            expected
        );
    }
}

#[test]
fn fuzzy_and_untranslated_messages_fall_back_to_english() {
    let fixture = Fixture::new();
    let locale_dir = fixture.compile_po(
        "es",
        "msgid \"\"\n\
         msgstr \"\"\n\
         \"Content-Type: text/plain; charset=UTF-8\\n\"\n\
         \"Language: es\\n\"\n\
         \"Plural-Forms: nplurals=2; plural=(n != 1);\\n\"\n\
         \n\
         msgid \"Preferences\"\n\
         msgstr \"Preferencias\"\n\
         \n\
         msgid \"Untranslated fallback\"\n\
         msgstr \"\"\n\
         \n\
         #, fuzzy\n\
         msgid \"Fuzzy fallback\"\n\
         msgstr \"Traducción aproximada\"\n\
         \n\
         msgid \"Open %1$s\"\n\
         msgstr \"Abrir %1$s\"\n",
    );
    let output = run_child(
        "fallback_child_process",
        Some(&locale_dir),
        &[
            ("CARTAPACIO_FALLBACK_CHILD", "1"),
            ("LANGUAGE", "es"),
            ("LANG", "en_US.utf8"),
        ],
    );
    assert!(
        output.status.success(),
        "fallback child failed:\n{}",
        output_details(&output)
    );
}

#[test]
fn fallback_child_process() {
    if std::env::var_os("CARTAPACIO_FALLBACK_CHILD").is_none() {
        return;
    }
    gtk4::init().expect("GTK init sets the process locale from the environment");
    i18n::init();
    assert_eq!(t("Preferences"), "Preferencias");
    assert_eq!(t("Untranslated fallback"), "Untranslated fallback");
    assert_eq!(t("Fuzzy fallback"), "Fuzzy fallback");
    assert_eq!(tf("Open %1$s", &[&"home.md"]), "Abrir home.md");
}

#[test]
fn missing_catalog_falls_back_to_english() {
    let fixture = Fixture::new();
    let locale_dir = fixture.root.join("missing-locale");
    fs::create_dir_all(&locale_dir).expect("create empty locale dir");
    let output = run_child(
        "missing_catalog_child_process",
        Some(&locale_dir),
        &[
            ("CARTAPACIO_MISSING_CATALOG_CHILD", "1"),
            ("LANGUAGE", "es"),
            ("LANG", "en_US.utf8"),
        ],
    );
    assert!(
        output.status.success(),
        "missing catalog child failed:\n{}",
        output_details(&output)
    );
}

#[test]
fn missing_catalog_child_process() {
    if std::env::var_os("CARTAPACIO_MISSING_CATALOG_CHILD").is_none() {
        return;
    }
    gtk4::init().expect("GTK init sets the process locale from the environment");
    i18n::init();
    assert_eq!(t("Preferences"), "Preferences");
    assert_eq!(t("Untitled"), "Untitled");
    assert_eq!(tf("Open %1$s", &[&"home.md"]), "Open home.md");
}
