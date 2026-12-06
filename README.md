# cartapacio

[![PyPI - Version](https://img.shields.io/pypi/v/cartapacio.svg)](https://pypi.org/project/cartapacio)
[![PyPI - Python Version](https://img.shields.io/pypi/pyversions/cartapacio.svg)](https://pypi.org/project/cartapacio)

-----

## Table of Contents

- [Installation](#installation)
- [Development](#development)
- [License](#license)

## Installation

```console
pip install cartapacio
```

## Development

Development requires [Hatch](https://hatch.pypa.io/) 1.18 or newer and Python 3.13 or newer.

Run the checks from the repository root:

```console
hatch check
hatch check --fix
hatch test --cover
```

- `hatch check` runs Ruff and Pyrefly.
- `hatch check --fix` applies lint and formatting fixes.
- `hatch test --cover` runs the test suite and enforces the 90% coverage gate on the `cartapacio` source package.

## License

`cartapacio` is distributed under the terms of the [MIT](https://spdx.org/licenses/MIT.html) license.
