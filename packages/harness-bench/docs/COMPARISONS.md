# Comparing task runs

Use `harness_bench_run` twice with the same task, model, and `comparisonId`:

```text
suite="core" task="03-multi-step-edit" comparisonId="js-maintenance-v1"
condition="control" profile="headless-control" repeat=5
```

```text
suite="core" task="03-multi-step-edit" comparisonId="js-maintenance-v1"
condition="harness" profile="headless-with-maintenance" repeat=5
```

The control profile must run without the custom harness; the harness profile must include it. Keep the model and other run settings the same. Use a new comparison ID when you change the task setup or harness.

Open **Harness Bench → Compare** to see task success, mean Q, all-case pass rate, safety/regression gate failures, and the difference between the two arms. Time, fresh/total tokens, and estimated cost are averaged over successful runs only. The board groups only matching task, prompt hash, and model; it does not turn these results into official scores for external benchmarks.

Both arms need saved runs before a difference is shown. Runs created before they were tagged are not assigned retroactively.
