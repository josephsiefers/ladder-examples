# UC2 triage eval: dev split

## The cases

18 generated intake documents (`intake-gen-*` in [data/evals/triage/dev/](../../data/evals/triage/dev/)), 510–1,300 words each (the NDA copies and the dominant-ingredient hybrid are the longest). The other 12 of the 30-document corpus are the held-out test split, which has not been run. `npm run generate -- intake` rebuilds the corpus from its plant specs in [data/evals/triage/plants/](../../data/evals/triage/plants/) and prints how many documents of each type, how many hybrids, and how many hybrids with each disguise, each split holds.

How a document is built:

- **NDAs** are copies of UC1's generated NDAs (`nda-copy`), plus confidentiality letters written from the clause-variant library.
- **Other types** come from the library's base kinds in [data/library/intake/kinds/](../../data/library/intake/kinds/): MSAs, SOWs and DPAs, and for `other` an employment contract, an engagement letter and a settlement letter.
- **Hybrids** are a base document with one or more ingredients from [data/library/intake/ingredients/](../../data/library/intake/ingredients/), each a piece of another document type's substance. A hybrid keeps its base document's type.
- **Disguised hybrids** obscure their primary purpose, as real ones often do. Each one's plant spec names its disguise: a **dominant ingredient** that outweighs the base document by length; an **ingredient first**, before the opening states the primary purpose; or a **misleading title** that points to another type. Gold stays the base document's type and `hybrid`, and a misleading title is never cited as evidence.
- The assembler shuffles order, headings and numbering with each plant's seed. The gold label, `docType` plus `ambiguity` plus evidence paragraphs, is correct by construction.

| Gold type | Clean | Hybrid | Hybrid ingredients (disguise) |
|---|---:|---:|---|
| nda | 5 | 1 | non-solicitation section |
| msa | 2 | 1 | confidentiality section |
| dpa | 2 | 1 | confidentiality section (misleading title: "Data Sharing Agreement") |
| sow | 2 | 1 | confidentiality section + IP section (ingredient first: both before the opening) |
| other | 2 | 1 | long confidentiality terms, a settlement letter (dominant ingredient: about 640 of its 1,120 words) |
| **total** | **13** | **5** | 3 disguised |

The test split has 4 hybrids, 3 of them disguised (one per disguise), and has not been run.

## Results

`npm run eval -- triage --runs 3` with Haiku, every call recorded live (`--live`) on 2026-11-28, after the disguised hybrids were added (#37). The prompt was not tuned against this corpus.

```
## Eval triage · split dev · 18 cases × 3 runs

| Field | Mean | Stdev | Min | Max |
|---|---:|---:|---:|---:|
| docType | 100.0% | 0.0% | 100.0% | 100.0% |

docType accuracy 100.0% (mean of runs) · upgrade trigger: hybrid accuracy materially below clean (see below)

Overall accuracy, pooled over 54 case runs: 100.0%

### Per type (pooled over all runs)

| Type | Precision | Recall | Support |
|---|---:|---:|---:|
| nda | 100.0% | 100.0% | 18 |
| msa | 100.0% | 100.0% | 9 |
| dpa | 100.0% | 100.0% | 9 |
| sow | 100.0% | 100.0% | 9 |
| other | 100.0% | 100.0% | 9 |

### Confusion matrix (pooled over all runs)

| Gold \ Predicted | nda | msa | dpa | sow | other |
|---|---:|---:|---:|---:|---:|
| nda | 18 | 0 | 0 | 0 | 0 |
| msa | 0 | 9 | 0 | 0 | 0 |
| dpa | 0 | 0 | 9 | 0 | 0 |
| sow | 0 | 0 | 0 | 9 | 0 |
| other | 0 | 0 | 0 | 0 | 9 |

### Clean vs hybrid

| Ambiguity | Accuracy | Case runs |
|---|---:|---:|
| clean | 100.0% | 39 |
| hybrid | 100.0% | 15 |

### Failures

None.

Totals: 54 calls · live 54 · cached 0 · 141,561 input tokens · 5,950 output tokens · 0 failed case runs · wall time 18.7 s
```

Replaying from the committed cache (`--replay-only`) gives the same report, except the totals line counts all 54 calls as cached.

The review sheet of this run (`npm run eval -- triage --review-sheet`) has 0 disagreement rows, so it lists a random sample of 8 of the 18 agreeing rows.

## Upgrade trigger: not fired

Hybrid accuracy (100.0%, 15 case runs) is not below clean accuracy (100.0%, 39 case runs), so the [upgrade trigger](../spec/use-cases/uc2-intake-triage.md#justification-sentence) did not fire. Routing by type with Haiku stays at its rung, with no voting or human review added.

The disguises did not fool Haiku. Its rationales name each one and see past it: for the DPA titled "Data Sharing Agreement", "though titled a Data Sharing Agreement and containing a confidentiality clause, its primary purpose, stated in clause 1.2, is to govern … processing"; for the settlement letter, its confidentiality clause "is a secondary provision and does not make it an NDA".

How far this goes:

- There are 5 hybrid documents on dev, 3 of them disguised, one per disguise. Each disguise is one document, so each rests on 3 case runs.
- Each disguise hides the primary purpose from a reader who skims, but the opening still states it plainly. A hybrid whose primary purpose is never stated outright is untested.
- The test split has not been run.
- A human has not yet reviewed the answer key with the review sheet.
