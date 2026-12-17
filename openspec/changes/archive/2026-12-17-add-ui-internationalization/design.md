# Design

## Context

See `proposal.md` for motivation and `specs/` for required behavior. Today all UI text is hardcoded English in `src/app/`, capability and plugin descriptors are built as English strings in GTK-free core modules, notebook path failures carry a free-form English `reason: String`, the journal calendar uses hardcoded English month and weekday arrays, file sizes are formatted with hardcoded units, and packaging ships one English `.desktop` file. The repository forbids storing compiled binaries, `unsafe_code` is forbidden, core modules must stay GTK-free, and every change must keep the existing strict verification green.

## Goals / Non-Goals

**Goals:**
- Add a small gettext-based localization domain that is safe to call from GTK-free core modules and from the GTK front end.
- Make every user-facing string a complete translatable message, with safe placeholder interpolation and plural support.
- Replace free-form path reasons with typed domain problems and localize messages in the presentation layer.
- Use locale-aware formatting for dates and file sizes.
- Keep translation sources in the repository as text only and generate compiled catalogs during development and release packaging.
- Localize the desktop entry and install compiled catalogs from release archives.

**Non-Goals:**
- No in-app language switcher; the locale follows the desktop environment at process start.
- No translation of documentation, README, `install.sh` console output, note content, or user data.
- No runtime-loaded translation plugins or changes to the compile-time capability/plugin registries.
- No new GTK dependency in core modules and no committed `.mo` or generated desktop files.

## Decisions

### 1. Gettext binding and `src/i18n` domain

Use `gettext-rs` (the safe Rust binding to system gettext) and add a new UI-independent domain at `src/i18n/` with `mod.rs`, `format.rs`, and `tests.rs`. `i18n::init()` is called from `main.rs` before `adw::Application` is built. It binds the gettext domain (`cartapacio`) and selects it; GTK's startup path initializes the process locale before UI construction, so localization is active before any interface text is built. The locale directory is resolved in this order: `CARTAPACIO_LOCALEDIR` when set, `<executable>/../share/locale` (installed prefix), `<executable>/share/locale` (extracted archive), and a debug-only development fallback for `target/locale`. Missing directories or missing catalogs are non-fatal and leave English `msgid` strings in place.

Core modules (`notebook`, `capabilities`, `plugins`) may call `i18n` helpers because they only depend on libc gettext, not GTK; this keeps capability/plugin descriptors single-sourced instead of duplicating an id-to-label mapping in `src/app`. Alternatives considered: Fluent/i18n-embed (better for embedded catalogs but non-standard for GNOME, adds catalog packaging complexity) and translating only in `src/app` (would force duplicating registry metadata and error mappings).

### 2. Complete messages, placeholders, and plurals

Expose a minimal API in `src/i18n`:

- `t(message: &'static str)` for simple messages.
- `tn(singular: &'static str, plural: &'static str, count: u64)` for count-dependent messages.
- `tf(template: &'static str, args: &[Value<'_>])` and `tnf(...)` for templates with dynamic values.

Translatable strings are complete English sentences/templates with printf-style positional placeholders such as `%1$s` and `%2$d`, so translators can reorder arguments. A small pure-Rust formatter in `src/i18n/format.rs` substitutes `%s`, `%n$s`, `%d`, and `%%` safely without `unsafe`; it returns the template with placeholders intact or a safe fallback if arguments are missing, never panics. Placeholder convention is documented for translators and checked by catalog tooling where gettext supports format flags. This avoids `format!` with dynamic format strings, avoids concatenating translated fragments, and supports locales with different argument order. Alternatives considered: `formatx`/runtime format crates (still weak gettext integration) and hand-built string joins (rejected by the HIG translation guidance).

### 3. Locale-aware formatting

Replace `MONTH_NAMES`, `WEEKDAY_NAMES`, `month_heading`, and `day_accessible_name` string assembly in the journal calendar with GLib locale-aware date formatting (`glib::DateTime` with `%B`, `%Y`, and short weekday names), while keeping Monday-start grid construction and accessible status text as localized templates. Replace manual `format_size` logic in the Resource Explorer with `glib::format_size`. Format Properties and Page Fact timestamps through the shared GLib locale-aware `i18n::format_timestamp` helper instead of exposing raw RFC 3339 strings, while UTC/front-matter serialization in `chrono` remains untouched. Using GLib keeps locale data out of `chrono` and avoids introducing GTK types into core modules.

### 4. Typed path problems and localized presentation

Define a public `PathProblem` enum in the notebook domain (re-exported from `src/notebook/mod.rs`) with context-carrying variants for the current rejection cases: absolute path, hidden component, invalid component, empty path, missing file name, non-Markdown note, symlink, invalid parent, page-bundle-not-directory, page-bundle-symlink, source-without-name, hidden resource, non-regular file, and unsupported/missing entries. Change `NoteManagementError::InvalidPath` from `{ reason: String }` to `{ problem: PathProblem }`. Construction sites in `src/notebook/paths.rs`, `src/notebook/resources/mod.rs`, and `src/notebook/journal.rs` produce typed variants; domain `Display` implementations remain technical English for debugging and logs. Likewise, configuration diagnostics carry structured `ConfigProblem` and `ConfigPathProblem` values whose complete localized templates are rendered by `ConfigDiagnostic::message()`, and fatal configuration failures are mapped to complete localized messages in `src/app` without exposing raw domain reasons.

The GTK presentation layer owns user-facing failure text. Existing mapping helpers (`manage::inline_message`, `manage::toast_message`/`restore_error_message`, `resources::resource_error_message`, `resource_inline_error`, `properties` error display, shell save messages) become complete localized templates selected by error variant/context; they never call `error.to_string()` on a domain error to build UI text and never concatenate a prefix with a reason fragment. Underlying system `io::Error` detail is embedded into a complete localized template. The same rule applies to toasts currently built with `format!("... {}", ...)`.

Capability and plugin descriptors call `i18n::t`/`tf` for their label, description, and availability reason in their descriptor constructors. Tests run without locale initialization and therefore continue to assert English fallback strings; dedicated locale tests initialize in isolation.

### 5. Mnemonics and accessible names

Labels come from translated catalogs. `MnemonicAllocator` accepts the translated label, honors an explicit `_` marker placed by a translator when present, and otherwise selects unique candidate characters using Unicode alphabetic classification instead of ASCII-only filtering. Accessible names are always derived from the label with mnemonic markers stripped. Labels with no usable characters receive no mnemonic and remain fully usable. Existing English tests keep working in the uninitialized English locale, with added tests for accented and non-Latin labels.

### 6. Source-only catalogs, tooling, and packaging

Repository sources are text only:

- `po/cartapacio.pot` (gettext template), `po/<locale>/LC_MESSAGES/cartapacio.po` (translations when present), `POTFILES`, and `packaging/io.github.cartapacio.Cartapacio.desktop.in`.
- `scripts/i18n.sh` (or equivalent small tool script) supports extraction into the template, catalog checks (`msgfmt --check`), and compilation into an ignored output directory (`target/locale` by default).
- `.gitignore` includes `*.mo`; no `.mo` or generated `.desktop` is versioned.
- `.devcontainer/Dockerfile` installs GNU `gettext` (`xgettext`, `msgfmt`, `msgmerge`).
- `.github/workflows/release.yml` installs `gettext`, runs catalog validation, compiles `.po` files to `dist/<package>/share/locale/<locale>/LC_MESSAGES/cartapacio.mo`, and generates the localized desktop entry with `msgfmt --desktop` from the `.desktop.in` template before packaging.
- `install.sh` validates/copies the archive `share/locale` tree into `$PREFIX/share/locale` atomically (and updates/reinstalls it alongside binary, desktop entry, and icon). Missing locale directories in an archive remain non-fatal for forward compatibility.
- The `.desktop` file currently committed under `packaging/` is replaced by the `.desktop.in` template; release staging produces the concrete `.desktop` with `Exec` handling unchanged.

### Architecture and interactions

```mermaid
classDiagram
    class I18n {
        <<module src/i18n>>
        +init()
        +t(message) String
        +tn(singular, plural, count) String
        +tf(template, args) String
        +tnf(singular, plural, count, args) String
    }
    class Formatter {
        <<pure Rust src/i18n/format.rs>>
        +substitute(template, args) String
        +plural template handled by gettext
    }
    class DomainErrors {
        <<GTK-free notebook>>
        +NoteManagementError
        +PathProblem
    }
    class Descriptors {
        <<GTK-free capabilities and plugins>>
        +localized label and description
    }
    class AppPresentation {
        <<GTK src/app>>
        +localized labels, toasts, accessible names
        +error to complete message mapping
        +GLib date and size formatting
    }
    class Catalogs {
        <<text resources>>
        +po/cartapacio.pot
        +po/locale/LC_MESSAGES/cartapacio.po
        +POTFILES
    }

    I18n --> Formatter : delegates interpolation
    DomainErrors --> AppPresentation : typed failure variants
    Descriptors --> I18n : complete messages
    AppPresentation --> I18n : complete messages
    Catalogs ..> I18n : compiled at build time into ignored output
```

The design follows SOLID by keeping localization behind one small helper API and keeping error construction separate from presentation; DRY by having one catalog, one formatter, and shared error-mapping helpers instead of per-dialog string building; KISS by using gettext plus GLib formatting and plain text sources with no runtime plugin or binary embedding layer.

```mermaid
sequenceDiagram
    participant Main
    participant I18n
    participant Gettext
    participant UI
    Main->>I18n: init()
    I18n->>Gettext: setlocale, bindtextdomain, textdomain
    I18n->>I18n: resolve LOCALEDIR candidates
    Main->>UI: build_ui()
    UI->>I18n: t("Preferences")
    I18n->>Gettext: gettext("Preferences")
    Gettext-->>UI: translated text or msgid fallback
```

```mermaid
flowchart LR
    A[".po / .pot sources in repo"] -->|"scripts/i18n.sh compile (dev)"| B["target/locale (ignored)"]
    A -->|"release workflow msgfmt"| C["dist/<package>/share/locale (staging)"]
    D["packaging/*.desktop.in"] -->|"msgfmt --desktop in release"| E["dist/<package>/*.desktop"]
    C --> F["release archive contains compiled catalogs"]
    E --> F
    F -->|"install.sh copies into prefix"| G["$PREFIX/share/locale and desktop entry"]
```

## Risks / Trade-offs

- [Global locale state makes parallel tests flaky] -> Keep unit tests uninitialized (English fallback) and run catalog-loading checks in an isolated subprocess with a temporary compiled catalog.
- [Missing or stale `POTFILES`/catalogs can hide untranslated strings] -> Provide a documented extraction/check script and validate catalogs in CI; add tests for key UI/error messages and ensure new UI strings use the helper API.
- [Translators reorder or mistype placeholders] -> Document positional placeholder rules, keep the formatter non-panicking with safe fallback, and validate catalogs with `msgfmt --check`.
- [Compiled artifacts accidentally committed] -> Add `*.mo` and generated output rules to `.gitignore`, keep all generation under ignored/staging paths, and include a repository scan check/test.
- [GLib date/size formatting depends on locale initialization] -> Initialize locale before building UI and verify English fallback in tests and a compiled-catalog scenario in an isolated test.
- [Non-Latin labels may have fewer mnemonic candidates] -> Use Unicode alphabetic candidates, respect translator markers, and allow labels without mnemonics rather than failing construction.
- [Release packaging and installer changes can break existing archives] -> Extend release packaging tests/checks and make `install.sh` tolerate archives without locale directories while shipping catalogs when present.

## Migration Plan

1. Add `src/i18n` and dependencies/tooling, keeping all existing English output identical when no catalog is loaded.
2. Extract the template and wrap UI/core strings, refactor concatenated messages, calendar/size formatting, mnemonics, and typed `PathProblem` presentation in coherent groups.
3. Update packaging, release workflow, installer, and devcontainer; verify no compiled artifacts appear in the repository.
4. Add documentation and run the strict project checks. Rollback is straightforward: remove the i18n wrappers and catalog tooling changes together; source-only catalogs and generated artifacts remain isolated from note data and user preferences.
