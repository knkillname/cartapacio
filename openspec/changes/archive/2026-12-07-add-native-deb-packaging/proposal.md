# Proposal

## Why

Phases 0–5 left Cartapacio runnable through Hatch but not installable as a
native Ubuntu application. Change 42 turns the project into a reproducible
Debian package that installs the command, desktop entry, AppStream metadata,
icons, and GSettings schema on Ubuntu 26.10 without a private runtime.

## What Changes

- Add a `debian/` packaging tree using `debhelper`, `dh-python`, and `pybuild`
  with the existing Hatchling backend.
- Bump the application to `0.1.0` and keep the package, About window, and
  AppStream release entry in agreement.
- Install the Python package under `/usr/lib/python3/dist-packages`, the
  `cartapacio` command under `/usr/bin`, and integration assets under
  `/usr/share`.
- Declare Ubuntu runtime and build dependencies, including the GI typelibs and
  Python packages already available in Ubuntu 26.10.
- Add local `hatch run ci` and `hatch run package` tasks.
- Add packaging metadata tests and document the build/install workflow.

## Capabilities

### New Capabilities

- `packaging`: A reproducible Debian package that installs Cartapacio and its
  desktop integration using system Python and Ubuntu packages.

### Modified Capabilities

None.

## Impact

- `debian/`: new package metadata, rules, changelog, copyright, and install
  manifest.
- `pyproject.toml`: local CI and package tasks; version parity remains owned by
  `src/cartapacio/__about__.py`.
- `src/cartapacio/__about__.py` and AppStream metainfo: version `0.1.0`.
- `README.md`: build prerequisites, package command, and install command.
- `tests/unit/test_packaging.py`: packaging contract tests.
- `.gitignore`: Debian build artifacts.
