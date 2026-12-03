# dsh-cost-meter pricing core

This directory contains only the provider/model price-matching and token-cost calculation modules adapted from `dsh-cost-meter` 1.9.103.

Source: https://github.com/Han-1413141/dsh-cost-meter/tree/fcbf45d3f75798c38904851f0c7e4c16d0e91d54/lib
Package: https://www.npmjs.com/package/dsh-cost-meter/v/1.9.103
License: MIT; see `LICENSE`.

The included module is intentionally limited to static/default price matching and cost calculation. It does not include the separate plugin's ledger, Host bootstrap, network calls, quota/account integration, or UI. Provider-specific runtime config such as custom prices and multipliers must be supplied by Harness Bench; estimates are not invoices.
