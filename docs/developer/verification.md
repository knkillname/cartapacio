# 🧪 Verification

:::{admonition} ⚡ TL;DR
Run `hatch run ci` before archiving. It checks the code, runs the full test
suite with the coverage gate, and builds the documentation with warnings as
errors.
:::

## ✅ Standard checks

| Command | What it verifies |
| --- | --- |
| `hatch check` | Ruff formatting and linting, plus Pyrefly types |
| `hatch run oo` | Application and tooling source keep behavior inside classes and use underscore-free module names |
| `hatch test --cover` | The full suite and the 90% coverage gate |
| `hatch run docs` | The Sphinx site and its references |
| `hatch run ci` | All of the above in one local run |

## 🖥️ UI tests

The UI tests need a display. Use a virtual display when none is available:

```console
xvfb-run -a hatch test tests/ui -q
```

## 🔁 End-to-end lifecycle

The end-to-end test drives the real application through create, edit, preview,
rename, move, search, delete, and undo:

```console
hatch test tests/e2e -q
```

## ⏱️ Performance budgets

The performance suite builds a temporary 5,000-page Wiki Folder with 50
sections, assets, and links:

```console
hatch run perf
```

| Measurement | Budget |
| --- | --- |
| 5,000-page scan | Under 3 seconds |
| Search query | Under 300 milliseconds |
| Preview render | Under 150 milliseconds |
| Bulk rename and link rewrite | Under 30 seconds |

The default `hatch run ci` excludes the `performance` marker; run
`hatch run perf` explicitly when you need the numbers.

:::{admonition} ⚠️ Warning
Do not lower a performance budget or skip a failing test to make a release
pass. Record a documented exception instead.
:::

:::{admonition} 💡 Tip
When a UI test flakes, look for pending timers or global signal handlers that
outlive the window. Fix the teardown rather than weakening the assertion.
:::

:::{admonition} 🔍 In detail
The coverage gate is configured in `pyproject.toml` and applies to the
`cartapacio` source package. The performance tests are marked separately so a
normal local run stays fast.
:::

:::{admonition} 📌 Remember
A green `hatch run ci` is the minimum bar. Review the diff, run the relevant
manual check, and only then archive the change.
:::
