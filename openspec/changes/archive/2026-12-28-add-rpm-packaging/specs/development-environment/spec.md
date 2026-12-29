# Spec Delta

## ADDED Requirements

### Requirement: RPM packaging tooling and Fedora validation environment
The Ubuntu development and verification environments MUST provide the RPM packaging tools needed for fixture-based RPM structural tests, and CI MUST provide a Fedora environment capable of installing, launching, upgrading, and removing the built RPM without requiring contributors to run Fedora locally.

#### Scenario: Ubuntu can run structural RPM tests
- **WHEN** the Ubuntu verification environment runs RPM packaging tests
- **THEN** `rpmbuild`, `rpm`, and RPM payload extraction tools are available and the fixture-based package checks pass

#### Scenario: CI provides Fedora runtime validation
- **WHEN** the verification or release workflow runs the RPM validation job
- **THEN** a Fedora container environment installs the built RPM with its native package manager and runs the headless application smoke and lifecycle checks without relying on Ubuntu-only package tools
