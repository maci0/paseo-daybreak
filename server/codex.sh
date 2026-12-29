#!/bin/sh
case "${PASEO_DAYBREAK-}" in
  true)
    if ! node --experimental-strip-types "$(dirname "$0")/check-launch.mts"; then
      PASEO_DAYBREAK=false
    fi ;;
  false) ;;
  "") exec codex "$@" ;;
  *) echo "Invalid PASEO_DAYBREAK value" >&2; exit 1 ;;
esac
unset PASEO_DAYBREAK_LOGIN
exec codex -c "daybreak=$PASEO_DAYBREAK" "$@"
