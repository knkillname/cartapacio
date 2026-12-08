---
content-type: text/vnd.cartapacio.page+markdown
schema-version: 1
created: "1614-11-13T08:00:00Z"
description: The plan for a second island, with the governor's ledger and administration
categories: [Projects, Governance]
tags: [governance, barataria, administration]
toc: true
---

# Project: A Second, Better Island for Sancho

**Status:** Under review · **Beneficiary:** Sancho Panza · **Consultant:** Don Quixote

## Background

In the year of our Lord 1614, my squire governed the island of Barataria for ten days. He judged wisely, ate heartily, and resigned before breakfast on the eleventh. He says the island was too small for his proverbs. I say the proverbs were too large for the island.

## The shape of the administration

```mermaid
flowchart TD
  G["⚖️ Governor"] --> C["📜 Clerk"]
  G --> T["💰 Treasurer"]
  G --> J["⚖️ Justice"]
  C --> L["📚 Ledger"]
  T --> P["🥖 Pantry"]
  J --> P
  L --> G
```

## Requirements for a suitable island

| Requirement | Why it matters | Barataria's performance |
| --- | --- | --- |
| No physicians at the table | A governor should be allowed to eat | Failed |
| No nocturnal visitations | Sleep is a part of justice | Failed |
| A pantry within sight | Morale | Failed |
| One honest secretary | To write down what is decided | Failed |
| A horse | Dignity | Failed |
| No enchanters | Administrative clarity | Unknown |

## The governor's ledger

Barataria's administration ran on bread, fines, and arithmetic. The governor's clerk, who could write but not govern, kept the accounts in a book the governor could not read.

Each day the treasury balance was the income minus the obligations:

```math
S = I - (B + W + J)
```

The income came from the taxed households, less the share excused for hardship:

```math
I = h \times t \times (1 - e)
```

Here `h` is the number of households, `t` the tax on each, and `e` the excused share. The pantry's bread for the day was <span class="math">\(B = p \times d \times r\)</span>, with `p` people, `d` days, and `r` the ration. When `S` fell below zero, the governor did what he knew best: he reduced the physicians' allowance.

The clerk also kept the disenchantment account, which was not strictly a public expense. Spread evenly over `d` days, the sentence was:

```math
L = \frac{3300}{d}
```

At one lash a day the debt would outlast the government. At <span class="math">\(L = \frac{3300}{30} = 110\)</span> a day it would last a month and ruin the squire. The governor preferred to leave the account unpaid.

## Curriculum for the new governor

1. Reading: enough to recognize his own name in a decree.
2. Writing: enough to sign it, or to draw a mark that resembles a signature.
3. Law: the difference between a law and a proverb. This is the difficult part.
4. Silence: the most advanced subject, and the one I have least mastered myself.
5. Mercy: to be used after the law, not instead of it.

## One day of governance

```mermaid
sequenceDiagram
  participant S as Sancho
  participant C as Clerk
  participant T as Treasurer
  participant P as Pantry
  S->>C: Record the day's judgments
  C->>T: Send the fines
  T->>P: Buy bread
  P-->>S: Breakfast, if the physicians allow
```

## Candidate islands

- **Barataria** — declined by the governor. Too many doctors.
- **The Island of the Trifaldi** — cursed, and possibly not an island.
- **Terra Firme** — not an island, but Sancho does not know the difference.
- **His own house** — small, but he owns it; under serious consideration.

## Next steps

- [ ] Draft a letter to the Duke requesting a quieter island
- [ ] Ask Sancho to list the duties he would accept
- [ ] Secure a secretary who can spell "governor"
- [ ] Rehearse a day of governance without flogging, fasting, or physicians
- [ ] Read [Sancho's daily log](../People/SanchoPanza/DailyLog.md) for lessons learned

## Related

- [Sancho Panza](../People/SanchoPanza.md)
- [Letter to Teresa](../People/SanchoPanza/LetterToTeresa.md)
- [The disenchantment of Dulcinea](DulcineaDisenchantment.md) — a related personnel matter.
