# Spec Delta

## ADDED Requirements

### Requirement: Automatic runtime dependency installation
The installer MUST install missing GTK 4 and libadwaita runtime packages (`libgtk-4-1` and `libadwaita-1-0`) through `apt-get` before downloading Cartapacio, using `sudo` when not running as root, and MUST re-check the shared libraries after installation.

#### Scenario: Missing libraries are installed automatically
- **WHEN** `libgtk-4.so.1` or `libadwaita-1.so.0` is missing and the installer runs as root or as a user with `sudo` and `apt-get`
- **THEN** it runs `apt-get update` and installs `libgtk-4-1` and `libadwaita-1-0` non-interactively, re-checks the libraries, and continues with the release installation when they are present

#### Scenario: Automatic installation can be disabled
- **WHEN** the user passes `--no-install-deps` and a runtime library is missing
- **THEN** the installer exits non-zero before downloading or writing files and prints the manual `sudo apt install libgtk-4-1 libadwaita-1-0` command

#### Scenario: Dependency installation failure is actionable
- **WHEN** `apt-get` or `sudo` is unavailable, package installation fails, or the libraries are still missing after installation
- **THEN** the installer exits non-zero without writing Cartapacio files and prints the manual apt command

#### Scenario: Installer documentation covers dependencies
- **WHEN** a user reads the Quick Start section of `README.md`
- **THEN** automatic runtime dependency installation and the `--no-install-deps` option are documented
