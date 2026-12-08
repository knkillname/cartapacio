# Spec Delta

## MODIFIED Requirements

### Requirement: Immediate, persistent appearance

The Appearance choice SHALL offer Follow System, Light, and Dark. Changing it
SHALL apply the Adwaita colour scheme immediately and SHALL store the
preference in settings. An open vault's `cartapacio.yaml` appearance override
SHALL take precedence over the stored app-wide choice.

#### Scenario: Choosing Dark

- **WHEN** Dark is selected and the current vault has no appearance override
- **THEN** the style manager uses the dark scheme and the stored appearance is `dark`

#### Scenario: Reopening preferences

- **WHEN** Preferences opens after a stored choice
- **THEN** the appearance row shows that choice

#### Scenario: Keeping a vault override

- **WHEN** Dark is selected while the current vault overrides appearance with Light
- **THEN** the stored app default becomes Dark and the open vault stays Light
