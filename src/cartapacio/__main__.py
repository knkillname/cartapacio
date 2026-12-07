# SPDX-FileCopyrightText: 2026-present Mario Abarca <knkillname@gmail.com>
#
# SPDX-License-Identifier: MIT
"""Run Cartapacio with ``python -m cartapacio``."""

import sys

from cartapacio.entrypoint import EntryPoint

if __name__ == "__main__":
    raise SystemExit(EntryPoint().run(sys.argv[1:]))
