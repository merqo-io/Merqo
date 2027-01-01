# paykit (api)

## Purpose

Routes PayKit calls into merqo. PayKit has no session here, so each route
authenticates by shared secret and treats the request as a hint to re-check,
never as proof of payment. The one route is the plan payment callback in
`payment-status/`.

## Parent

[api](../README.md)
