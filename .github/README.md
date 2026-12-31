# .github

## Purpose

GitHub-specific configuration: CI workflows and automated dependency updates.

## Contents

- `dependabot.yml`: Dependabot for `npm` and `github-actions`, weekly with a 7-day cooldown and `open-pull-requests-limit: 0`, so only security-advisory PRs are opened.
- `workflows/`: the GitHub Actions pipelines; `workflows/README.md` describes each file.

## Parent

[merqo](../README.md)
