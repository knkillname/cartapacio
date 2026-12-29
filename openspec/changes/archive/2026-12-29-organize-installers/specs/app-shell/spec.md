# Spec Delta

## MODIFIED Requirements

### Requirement: Desktop folder-path launch
The desktop entry template MUST accept a folder path argument and declare folder MIME association for explicit "Open With" launches, and the installer MUST preserve that argument placeholder when rewriting the installed executable path.

#### Scenario: Desktop entry carries a folder placeholder
- **WHEN** the desktop template is generated for packaging or installation
- **THEN** its `Exec` uses the executable followed by `%f` and its `MimeType` includes `inode/directory`

#### Scenario: Installed desktop entry keeps the placeholder
- **WHEN** `install/install-linux.sh` rewrites `Exec` to the installed binary's absolute path
- **THEN** the resulting `Exec` line ends with `%f` and passes the selected folder path to Cartapacio

#### Scenario: Desktop launch opens the selected folder
- **WHEN** a launcher passes an existing notebook folder path through the desktop file
- **THEN** Cartapacio opens that folder as the active notebook using the same path-handling flow as the command line
