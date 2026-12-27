# PlaceHub | Campus email benchmark

**Scope** — 105 synthetic emails. Only the existing local filter and rules ran here. No real inbox, Ollama or hybrid results were measured.

## Findings

- The candidate filter missed 21 of 90 relevant messages. The misses comprised 9 selections, 6 rejections, 2 openings, 2 assessments and 2 review notices. It also passed 5 of 15 unrelated messages.
- Of 75 messages that should create or advance a card, 42 passed the filter with the right stage and company. This 56% figure excludes database operations and Gmail search.
- Without filtering, the rules put 19 actionable messages into review. None were ignored, but review still prevents automatic progress. A merit scholarship notice was misidentified as a hiring opportunity (case097).
- On the separate 35-case test split, 23 classifications were correct. The 75.2% overall result includes the development split. Do not present either figure as real-world LLM performance.
- The rules alone do not propose events. They missed all ten annotated dates, including three application deadlines. The model comparison needs to run locally.

## Recommended next experiment

Compare rules and hybrid on the same messages first. Then separately test broader candidate filtering for decisions such as “you have been hired” and “unable to proceed”. Track unrelated email imports too. Validate with fresh anonymized messages before changing production filters.

## Measured baseline

synthetic · Rules only. No model was run.

|Split|Mode|Correct|Accuracy|Macro F1|Relevance P/R|Company|Events F1|Deadline F1|Stage + company after filter|Mean ms|Errors|
|---|---|---|---|---|---|---|---|---|---|---|---|
|dev|rules|56/70|80.0%|82.0%|93.8% / 100.0%|89.8%|0.0%|0.0%|29/50|1.125|0|
|test|rules|23/35|65.7%|69.6%|90.9% / 100.0%|79.3%|0.0%|0.0%|13/25|0.477|0|
|all|rules|79/105|75.2%|78.1%|92.8% / 100.0%|86.4%|0.0%|0.0%|42/75|0.909|0|

Local candidate filter passed 69 of 90 relevant emails and 5 unrelated emails. Gmail search itself was not tested.

## rules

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