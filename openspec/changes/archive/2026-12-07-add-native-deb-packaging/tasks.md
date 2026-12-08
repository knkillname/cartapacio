# Tasks

## 1. Packaging skeleton

- [x] 1.1 Add `debian/control` with build and runtime dependencies.
- [x] 1.2 Add `debian/rules`, `debian/changelog`, `debian/copyright`,
  `debian/cartapacio.install`, and `debian/source/format`.
- [x] 1.3 Install the Python package, command, desktop entry, AppStream
  metadata, icons, and GSettings schema in standard paths.

## 2. Version and tasks

- [x] 2.1 Bump `__about__.__version__` and the AppStream release to `0.1.0`.
- [x] 2.2 Add `hatch run ci` and `hatch run package`.
- [x] 2.3 Ignore Debian build artifacts.

## 3. Verification

- [x] 3.1 Add packaging metadata tests for version parity, dependencies,
  installed paths, and referenced assets.
- [x] 3.2 Document build prerequisites, packaging, and installation in the
  README.
- [x] 3.3 Run `hatch check`, `hatch test --cover`, and `hatch run ci`.
- [x] 3.4 Build and install the `.deb`; verify `cartapacio --version` and the
  desktop identity.

## Workflow follow-up

- [x] Archive the change.
