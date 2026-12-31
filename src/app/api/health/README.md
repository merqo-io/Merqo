# health

## Purpose

Liveness probe for CI's smoke gate and uptime monitors.

## Contents

- `route.ts` — `GET /api/health` returns `{ status: "ok", timestamp }` with
  HTTP 200. Public, no database or session access, wrapped in `withLogging`.

## Parent

[api](../README.md)
