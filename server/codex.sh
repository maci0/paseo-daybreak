#!/bin/sh
case "${PASEO_DAYBREAK-}" in
  true|false) exec codex -c "daybreak=$PASEO_DAYBREAK" "$@" ;;
  "") exec codex "$@" ;;
  *) echo "Invalid PASEO_DAYBREAK value" >&2; exit 1 ;;
esac
