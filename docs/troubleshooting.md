# Troubleshooting

See the complete runbook and demo scripts in [README](../README.md).

- Check `/health` and the printed loopback URL.
- Inspect `/api/state` for preserved request responses and delivery events.
- Read correlation IDs and Retry-After before retrying.
- Reconcile timeouts with the original key. Inspect delivery separately from API acceptance.
