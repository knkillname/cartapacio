## ADDED Requirements

### Requirement: Trash retention configuration
`cartapacio.toml` MAY contain a `[trash]` table with an optional `retention` token equal to `1h`, `1d`, `3d`, `7d`, `14d`, or `30d`; an absent value MUST mean automatic emptying off, invalid values MUST be ignored with a per-key diagnostic, and edits MUST preserve comments, formatting, unknown keys, and unrelated settings.

#### Scenario: Valid retention tokens are read
- **WHEN** `cartapacio.toml` contains `[trash] retention = "7d"` or another allowed token
- **THEN** the loaded configuration exposes that discrete retention period for the notebook

#### Scenario: Absent retention disables automatic emptying
- **WHEN** `cartapacio.toml` omits the `[trash]` table or omits `retention`
- **THEN** the loaded configuration exposes automatic Trash emptying as off (no period) and no automatic expiration runs

#### Scenario: Invalid retention value is ignored per key
- **WHEN** `cartapacio.toml` sets `retention` to `0`, a number of days outside the allowed tokens, `"2d"`, or another invalid value alongside other valid settings
- **THEN** a toast reports the invalid setting, retention falls back to off, other valid settings still apply, and the file remains unchanged

#### Scenario: Format-preserving retention updates
- **WHEN** the user enables or changes automatic emptying while `cartapacio.toml` contains comments, custom formatting, an unknown key, and unrelated settings
- **THEN** only the `[trash] retention` value is added or updated, and existing comments, formatting, unknown keys, and unrelated settings remain present

#### Scenario: Disabling automatic emptying removes the key
- **WHEN** the user turns automatic Trash emptying off
- **THEN** the `retention` key is removed from `[trash]` while comments, unknown keys, and unrelated settings are preserved, leaving automatic emptying off

#### Scenario: Failed retention write keeps previous configuration
- **WHEN** writing a retention update fails
- **THEN** a brief toast is shown, `cartapacio.toml` remains unchanged, and the previous effective retention and setting value stay active

### Requirement: Trash retention settings control
Under the generated `trash` plugin row, Notebook Settings MUST show a localized `Automatic Trash Emptying` switch and an `Empty Trash after` drop-down containing only `1 hour`, `1 day`, `3 days`, `7 days`, `14 days`, and `30 days`; enabling with no stored value MUST select `30 days`, valid changes MUST apply immediately, and the controls MUST be hidden while the `trash` plugin is inactive.

#### Scenario: Settings dialog shows stored period
- **WHEN** the user opens Notebook Settings for a notebook with an active `trash` plugin and `[trash] retention = "14d"`
- **THEN** the automatic emptying switch is on and the drop-down shows the localized `14 days` option

#### Scenario: Enabling automatic emptying selects 30 days by default
- **WHEN** neither `[trash]` nor `retention` exists and the user turns on Automatic Trash Emptying
- **THEN** the drop-down becomes enabled showing localized `30 days`, `cartapacio.toml` gains `[trash] retention = "30d"`, and automatic expiration becomes active at the next scheduled check

#### Scenario: Choosing a period updates the token
- **WHEN** the user selects `1 hour`, `1 day`, `3 days`, `7 days`, `14 days`, or `30 days` from the enabled drop-down
- **THEN** `cartapacio.toml` is updated format-preservingly with the matching token (`1h`, `1d`, `3d`, `7d`, `14d`, or `30d`) and the new threshold applies without restarting

#### Scenario: Switching automatic emptying off disables the drop-down
- **WHEN** the user turns the Automatic Trash Emptying switch off
- **THEN** the `[trash] retention` key is removed, the drop-down becomes insensitive, existing Trash entries remain, and no further automatic expiration runs

#### Scenario: Retention controls hide when Trash plugin is inactive
- **WHEN** the active notebook disables the `trash` plugin
- **THEN** the plugin row remains visible in Notebook Settings for re-enabling, while the automatic emptying switch and drop-down are hidden and stored retention remains unchanged

#### Scenario: Retention controls are keyboard accessible and localized
- **WHEN** the user navigates Notebook Settings with Tab, arrow keys, Space, and Return in any shipped locale
- **THEN** the switch and drop-down are reachable with visible focus indicators, accessible names, localized options, and logical focus order
