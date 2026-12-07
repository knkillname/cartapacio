# Spec Delta

## ADDED Requirements

### Requirement: Create page primitive

The repository SHALL create a page file with the contract document and SHALL
create missing parent namespace directories. It SHALL NOT create a same-named
namespace directory for a top-level page.

#### Scenario: Creating a page in a new namespace

- **WHEN** a page is created below a missing namespace directory
- **THEN** the directory is created and the page file is written atomically

#### Scenario: Creating a top-level page

- **WHEN** a page is created at the root
- **THEN** only its Markdown file is written
