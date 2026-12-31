# health

## Purpose

Liveness probe for CI's smoke gate and uptime monitors. `GET /api/health` is
public and answers 200 with `{ status: "ok", timestamp }`, with no database or
session access.

## Parent

[api](../README.md)
