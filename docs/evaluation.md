# PlaceHub extraction evaluation

[Project README](../README.md) · [Benchmark cases](../server/evaluation/cases.json) · [Scoring implementation](../server/evaluation/score.cjs)

**Question.** Can PlaceHub identify the right employer and hiring stage from a campus email, and how often does the import filter prevent that update?

The hybrid method had the highest overall classification accuracy, **85/105 (81.0%)**. Qwen2.5-7B alone classified two more examples correctly on the 35-case test split. With the local candidate filter included, hybrid identified the correct company and stage for **47/75 (62.7%)** actionable messages.

## Dataset and protocol

The synthetic English dataset has 15 cases per label across Available, Assessment, Interview, Accepted, Rejected, Review required and Ignored. Each class contributes 10 development and 5 test cases. The two splits use different companies. The test split is small and the examples were designed with knowledge of the implementation.

Each email was evaluated independently with an empty company list. The runner scored all messages even if the local filter excluded them. This separates extraction quality from import coverage.

1. **Rules** applies the campus heuristics without a model prediction.
2. **AI** uses the schema-constrained response from local Qwen2.5-7B.
3. **Hybrid** combines that same response with company matching, stage evidence checks and date validation. A second inference is unnecessary.

The run completed without inference errors. Average hybrid latency was about 7.71 seconds per email on the machine used for the run. Latency includes the shared inference time. It excludes Gmail search and database writes.

## What the aggregate score misses

| Check | Observed result |
| --- | --- |
| Local candidate filtering | Passed 69 of 90 relevant examples and 5 of 15 unrelated examples |
| Missed relevant messages | 9 selections, 6 rejections, 2 openings, 2 assessments and 2 review notices |
| Hybrid company identification | Correct on 84 of 88 examples with a labeled company |
| Actionable cases before filtering | Correct stage and company on 62 of 75 |
| Actionable cases after filtering | Correct stage and company on 47 of 75 |
| Manual review | 34 predicted reviews, including 15 intended reviews, 13 actionable cases and 6 unrelated messages |
| Event extraction | 8 of 10 annotated events matched, including 2 of 3 deadlines |

The first priority is to check the import rules against additional selection and rejection messages. A downstream model cannot recover a message excluded during import. Broadening the filter also risks admitting unrelated notices. For example, the hybrid method interpreted a scholarship announcement as a hiring opportunity in `case097`.

## Reading the metrics

- **Accuracy** counts correct seven-class predictions. **Macro F1** averages the F1 scores of the represented classes with equal weight.
- **Relevance** includes messages that require review. A 100% relevance recall at extraction time is compatible with missing messages at the earlier filtering step.
- **Company accuracy** uses only cases with a labeled company and normalizes case and whitespace. **Stage + company after filter** requires both predictions to be correct and the message to pass the filter.
- **Event F1** compares distinct event types and dates or UTC timestamps. The rules-only path has no event generator. The deadline subset is too small for a robust generalization.
- These scores describe synthetic examples. Gmail search, MIME parsing, existing card history, thread resolution, expiry checks and database updates are outside the benchmark. A real-world accuracy claim would require a separate, anonymized mailbox sample.

## Reproduce

Use the [local setup instructions](../README.md) and configure the same model. Run the following from the server directory with Ollama active.

```powershell
npm run build
node evaluation/run.cjs --mode all
```

To run only the test subset, append `--split test`. See the [evaluation guide](../server/evaluation/README.md) for custom cases. The runner writes a Markdown summary and per-case JSON to a local timestamped directory. The tables below record the original run. Case IDs refer to the checked-in synthetic dataset.

## Recorded results

synthetic · qwen2.5:7b

|Split|Mode|Correct|Accuracy|Macro F1|Relevance P/R|Company|Events F1|Deadline F1|Stage + company after filter|Mean ms|Errors|
|---|---|---|---|---|---|---|---|---|---|---|---|
|dev|rules|56/70|80.0%|82.0%|93.8% / 100.0%|89.8%|0.0%|0.0%|29/50|0.175|0|
|test|rules|23/35|65.7%|69.6%|90.9% / 100.0%|79.3%|0.0%|0.0%|13/25|0.058|0|
|all|rules|79/105|75.2%|78.1%|92.8% / 100.0%|86.4%|0.0%|0.0%|42/75|0.136|0|
|dev|ai|47/70|67.1%|69.4%|100.0% / 86.7%|66.1%|32.4%|50.0%|25/50|7408.939|0|
|test|ai|28/35|80.0%|80.6%|100.0% / 93.3%|82.8%|27.3%|33.3%|16/25|8324.484|0|
|all|ai|75/105|71.4%|73.1%|100.0% / 88.9%|71.6%|30.5%|42.9%|41/75|7714.121|0|
|dev|hybrid|59/70|84.3%|85.4%|93.8% / 100.0%|96.6%|90.9%|66.7%|31/50|7409.060|0|
|test|hybrid|26/35|74.3%|76.8%|90.9% / 100.0%|93.1%|85.7%|100.0%|16/25|8324.545|0|
|all|hybrid|85/105|81.0%|82.7%|92.8% / 100.0%|95.5%|88.9%|80.0%|47/75|7714.222|0|

Local candidate filter passed 69 of 90 relevant emails and 5 unrelated emails. Gmail search itself was not tested.

### Rules

0 relevant messages marked ignored. 1 unrelated or review cases assigned an actionable stage after filtering.

|Stage|Precision|Recall|F1|
|---|---|---|---|
|AVAILABLE|92.9%|86.7%|89.7%|
|ASSESSMENT|100.0%|73.3%|84.6%|
|INTERVIEW|100.0%|80.0%|88.9%|
|ACCEPTED|100.0%|60.0%|75.0%|
|REJECTED|100.0%|73.3%|84.6%|
|REVIEW_REQUIRED|37.5%|100.0%|54.5%|
|IGNORED|100.0%|53.3%|69.6%|

Rows are expected stages. Columns are predictions.

|Expected|AVAILABLE|ASSESSMENT|INTERVIEW|ACCEPTED|REJECTED|REVIEW_REQUIRED|IGNORED|ERROR|
|---|---|---|---|---|---|---|---|---|
|AVAILABLE|13|0|0|0|0|2|0|0|
|ASSESSMENT|0|11|0|0|0|4|0|0|
|INTERVIEW|0|0|12|0|0|3|0|0|
|ACCEPTED|0|0|0|9|0|6|0|0|
|REJECTED|0|0|0|0|11|4|0|0|
|REVIEW_REQUIRED|0|0|0|0|0|15|0|0|
|IGNORED|1|0|0|0|0|6|8|0|

Review these IDs for filter, stage, company or event mismatches.

case004, case007, case008, case010, case012, case013, case015, case017, case020, case021, case023, case024, case025, case029, case030, case032, case035, case037, case041, case042, case044, case045, case046, case047, case048, case050, case051, case052, case053, case055, case056, case057, case058, case060, case062, case063, case067, case068, case069, case070, case072, case074, case075, case076, case088, case096, case097, case098, case100, case101, case103, case105

### AI

10 relevant messages marked ignored. 4 unrelated or review cases assigned an actionable stage after filtering.

|Stage|Precision|Recall|F1|
|---|---|---|---|
|AVAILABLE|100.0%|73.3%|84.6%|
|ASSESSMENT|100.0%|66.7%|80.0%|
|INTERVIEW|90.9%|66.7%|76.9%|
|ACCEPTED|92.3%|80.0%|85.7%|
|REJECTED|78.6%|73.3%|75.9%|
|REVIEW_REQUIRED|28.6%|40.0%|33.3%|
|IGNORED|60.0%|100.0%|75.0%|

Rows are expected stages. Columns are predictions.

|Expected|AVAILABLE|ASSESSMENT|INTERVIEW|ACCEPTED|REJECTED|REVIEW_REQUIRED|IGNORED|ERROR|
|---|---|---|---|---|---|---|---|---|
|AVAILABLE|11|0|0|0|0|4|0|0|
|ASSESSMENT|0|10|0|0|0|3|2|0|
|INTERVIEW|0|0|10|0|0|5|0|0|
|ACCEPTED|0|0|0|12|0|1|2|0|
|REJECTED|0|0|0|0|11|2|2|0|
|REVIEW_REQUIRED|0|0|1|1|3|6|4|0|
|IGNORED|0|0|0|0|0|0|15|0|

Review these IDs for filter, stage, company or event mismatches.

case001, case003, case005, case006, case007, case009, case010, case011, case013, case014, case015, case016, case018, case019, case020, case021, case022, case023, case024, case026, case027, case028, case030, case031, case032, case033, case034, case036, case037, case038, case039, case040, case041, case042, case043, case044, case045, case046, case047, case048, case050, case051, case052, case053, case055, case057, case060, case062, case063, case065, case069, case070, case071, case072, case074, case076, case077, case078, case079, case080, case081, case082, case083, case084, case085, case086, case087, case088, case089, case090, case096, case097, case101, case103, case105

### Hybrid

0 relevant messages marked ignored. 1 unrelated or review cases assigned an actionable stage after filtering.

|Stage|Precision|Recall|F1|
|---|---|---|---|
|AVAILABLE|92.9%|86.7%|89.7%|
|ASSESSMENT|100.0%|73.3%|84.6%|
|INTERVIEW|100.0%|100.0%|100.0%|
|ACCEPTED|100.0%|73.3%|84.6%|
|REJECTED|100.0%|80.0%|88.9%|
|REVIEW_REQUIRED|44.1%|100.0%|61.2%|
|IGNORED|100.0%|53.3%|69.6%|

Rows are expected stages. Columns are predictions.

|Expected|AVAILABLE|ASSESSMENT|INTERVIEW|ACCEPTED|REJECTED|REVIEW_REQUIRED|IGNORED|ERROR|
|---|---|---|---|---|---|---|---|---|
|AVAILABLE|13|0|0|0|0|2|0|0|
|ASSESSMENT|0|11|0|0|0|4|0|0|
|INTERVIEW|0|0|15|0|0|0|0|0|
|ACCEPTED|0|0|0|11|0|4|0|0|
|REJECTED|0|0|0|0|12|3|0|0|
|REVIEW_REQUIRED|0|0|0|0|0|15|0|0|
|IGNORED|1|0|0|0|0|6|8|0|

Review these IDs for filter, stage, company or event mismatches.

case007, case008, case010, case013, case015, case020, case021, case023, case024, case030, case044, case046, case047, case048, case050, case051, case052, case053, case055, case057, case058, case060, case062, case063, case068, case069, case070, case072, case074, case075, case076, case088, case096, case097, case098, case100, case101, case103, case105
