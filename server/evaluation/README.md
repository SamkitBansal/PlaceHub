# PlaceHub extraction benchmark

This offline harness evaluates the existing Campus edition. No migrations, Gmail connection, Redis or running web server required. It does not change application data. Keep the existing server/.env when merging into your project. Run from server in PowerShell. On a fresh checkout, first run npm ci and npx prisma generate with your existing server configuration.

## Run the comparison

Use AI_ENABLED=true and OLLAMA_MODEL=qwen2.5:7b or qwen2.5:3b in server/.env. Start Ollama on your computer with the selected model installed. Check the model name with ollama list. No private messages are read. Only the benchmark inputs go to the configured local model.

```powershell
npm run evaluate -- --mode rules
npm run evaluate -- --mode all --limit 3
npm run evaluate -- --mode all
```

The last command compares all methods on 105 messages using 105 sequential model requests. The small smoke run is optional. The default npm run evaluate automatically runs rules only if the configured model is unavailable. Use --mode all for an explicit failure in that situation. Results are written to evaluation/reports/<timestamp>/report.md and results.json. Each run has its own folder. Partial model failures count against accuracy, produce an ERROR column and return a nonzero exit code. The script writes after the run finishes. Run npm test for regression checks.

## Method

The 105 examples are synthetic English messages, balanced across five stages plus review and ignore. Ten examples per class are development cases and five per class use different companies as a test split. The cases were authored with knowledge of the code. They are diagnostic examples, not independent evidence of real inbox accuracy. Use --split dev while tuning. Use --split test for a separate check. Build a fresh anonymized holdout for external claims.

* The local filter uses filterEmails before extraction. Every example also reaches each extraction method independently so that filter errors and extraction errors can be separated. This does not test the Gmail search query, MIME parsing, account history, thread matching, transactional writes, expired dates or duplicate prevention.
* Rules uses campusFacts with empty AI output. AI uses extractEmail with the existing prompt and schema. Hybrid reuses that same response, applies campusFacts and validateStatus, and validates event evidence via validateEvents. A missing stage or company on a relevant message means review. A failed inference is scored as ERROR for AI and hybrid to expose failures even where production can fall back to rules. There is no preloaded company list.
* The confusion matrix uses seven classes. Macro F1 averages F1 over classes with expected examples. Relevance includes review, so high relevance recall can coexist with poor automatic updates. The stage + company after filter column counts passing rows with the correct actionable stage and matching company, divided by all five-stage examples. It is a proxy for useful actions, not a database write count.
* Company accuracy uses labeled companies only, matching case-insensitively with normalized whitespace. False company guesses on remaining samples are counted separately in JSON. Event matching uses unique type and ISO date or UTC instant per message. The AI-only score uses the shared date parser without evidence validation. The rules have no event generator. Deadline metrics have just three positive cases. A dash means an undefined denominator. Mean latency includes the same model time in both AI and hybrid, excluding filter, preflight and database work.
* IDs, expected values, predictions and timing are in results.json. No raw subjects or bodies are written to the report, but extracted names and labels may still contain private information.

## Optional custom data

Copy cases.json into evaluation/private-local/cases.json, replace the sample messages and verified labels, and use only anonymized content. Use unique opaque IDs. Optional sender and snippet fields are supported. Each case is treated as independent. Keep the same company and mail thread in a single split. Valid events include DEADLINE@2027-02-03 and INTERVIEW@2027-06-17T09:00:00.000Z. Do not commit private data or generated reports.

```powershell
npm run evaluate -- --mode all --file evaluation/private-local/cases.json
```
