# @muou000/dsh-ssh

SSH workspace bindings, deployment tools and the current-session right-sidebar terminal for DeepSeek Harness.

The package manages SSH bindings, host-key trust, key or password credentials, deployment previews, remote operations, service logs and service restarts. The browser integration contributes an SSH provider to `@muou000/dsh-workspace-chooser` and exposes a terminal tab that follows the current Session workspace.

## Release

```sh
npm ci
npm run build:client
npm run check
npm publish --access public
```

Publishing uses the repository `NPM_TOKEN` secret and a matching `v*` tag.
