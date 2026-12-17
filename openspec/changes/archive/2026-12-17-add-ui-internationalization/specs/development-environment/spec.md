# Spec Delta

## ADDED Requirements

### Requirement: Gettext catalog tooling
The development container MUST include GNU gettext command-line tools on `PATH`, including `xgettext`, `msgfmt`, and `msgmerge`, so contributors can extract, validate, compile, and update translation catalogs without installing additional packages.

#### Scenario: Catalog tools are available
- **WHEN** a contributor runs `xgettext --version`, `msgfmt --version`, and `msgmerge --version` inside the container
- **THEN** all commands are found on `PATH`, exit with status code 0, and print their versions

#### Scenario: Catalogs compile locally without repository artifacts
- **WHEN** a contributor compiles the source `.po` catalogs with `msgfmt` into an ignored output directory
- **THEN** the command exits with status code 0 and writes `.mo` files only into that ignored directory
