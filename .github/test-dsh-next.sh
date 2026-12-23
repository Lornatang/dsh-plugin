test_package() {
  local install_args=(--no-audit --no-fund)
  if [[ ${PWD##*/} == dsh-security-audit ]]; then
    install_args+=(--ignore-scripts)
  fi
  npm ci "${install_args[@]}" && npm test && git diff --exit-code -- lib || return
  if [[ ${PWD##*/} == dsh-frontgate ]]; then
    npm run pack:verify
  fi
}

install_dsh_next() {
  npm install --prefix "$RUNNER_TEMP/pnpm" --no-audit --no-fund pnpm@12.16.1 &&
    npm install --prefix "$DSH_TEST_INSTALL_DIR" --ignore-scripts --no-audit --no-fund "@deepseek-ai/dsh@$DSH_TEST_VERSION"
}

test_dsh_next() {
  export PATH="$RUNNER_TEMP/pnpm/node_modules/.bin:$PATH"
  if [[ ${PWD##*/} == dsh-atlassian ]]; then
    npm run test:dsh &&
      DSH_TEST_MODE=server DSH_TEST_UPGRADE_FROM=legacy-fixture DSH_TEST_LANGUAGE=en-US npm run test:dsh &&
      DSH_TEST_MODE=server DSH_TEST_LANGUAGE=zh-CN npm run test:dsh
  else
    DSH_TEST_LANGUAGE=zh-CN npm run test:dsh
  fi
}
