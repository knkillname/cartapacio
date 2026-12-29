# Spec Delta

## MODIFIED Requirements

### Requirement: Only Markdown links are interactive
CamelCase words and other plain text MUST remain non-interactive in Read view. When the GitHub Markdown plugin is active, GFM autolink literals for `www.`, `http://`, `https://`, and email addresses MUST be interactive external links using the existing allowlisting opener rules; when the plugin is disabled or unavailable, bare URLs and email addresses MUST remain non-interactive plain text.

#### Scenario: Plain text stays plain
- **WHEN** Read view shows `SomePageName`, or a bare `https://example.com` while the GitHub Markdown plugin is disabled or unavailable, and also a valid Markdown link
- **THEN** only the Markdown link is activatable while the plain text is not

#### Scenario: GFM autolink opens externally
- **WHEN** the GitHub Markdown plugin is active and Read view displays a bare `https://example.com`, `www.example.com`, or email address autolink
- **THEN** the autolink is activatable and opens through the same external-opener allowlist as an explicit Markdown link without changing the note
