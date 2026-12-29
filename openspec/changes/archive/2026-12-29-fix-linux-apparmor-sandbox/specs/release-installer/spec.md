# Spec Delta

## ADDED Requirements

### Requirement: User-local AppArmor sandbox integration
When Ubuntu restricts unprivileged user namespaces, `install/install-linux.sh` MUST generate and attempt to install an AppArmor profile granting `userns` to the installed `<prefix>/lib/cartapacio/cartapacio` binary, using administrator permission interactively when needed, skip the profile step without prompting in non-interactive runs, avoid reloading an already matching profile, and warn without aborting the installation if the profile cannot be installed.

#### Scenario: Interactive restricted Ubuntu install configures AppArmor
- **WHEN** the installer runs in an interactive terminal on Ubuntu where `kernel.apparmor_restrict_unprivileged_userns` is `1` and `apparmor_parser` is available
- **THEN** it asks for administrator permission through `sudo`, writes the user profile attached to the installed binary path, reloads it with `apparmor_parser`, and the application can launch from the desktop application grid with Electron's sandbox enabled

#### Scenario: Matching AppArmor profile avoids repeated sudo
- **WHEN** the generated profile already matches the installed prefix
- **THEN** the installer skips writing and reloading the profile without requesting administrator permission again

#### Scenario: Non-interactive install skips AppArmor prompt
- **WHEN** the installer runs without an interactive terminal
- **THEN** it completes the installation without prompting for `sudo` or writing an AppArmor profile

#### Scenario: AppArmor profile failure warns without aborting installation
- **WHEN** administrator permission is unavailable, declined, or `apparmor_parser` fails
- **THEN** the installer keeps the installed application files and prints a warning explaining that launching from the application grid may fail and how to rerun the installer or install the Debian package
