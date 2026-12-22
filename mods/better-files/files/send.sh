#!/bin/sh
# send.sh LOG DEST SRC...: copies the files and folders SRC to DEST (host:folder/) with
# rsync over ssh, in the background. LOG gets "TOTAL <bytes>", "PID <rsync>", rsync's
# --progress output, then "EXIT <code>"; LOG.err gets rsync's errors. The sidebar reads it for the progress bar.
log=$1 dest=$2
shift 2
mkdir -p "$(dirname "$log")"
(
  # GNU stat (Linux) takes -c, macOS stat -f.
  if stat -c %s / >/dev/null 2>&1; then size="-c %s"; else size="-f %z"; fi
  total=$(find "$@" -type f -exec stat $size {} + 2>/dev/null | awk '{s += $1} END {print s + 0}')
  echo "TOTAL $total"
  # DEST's path comes quoted for the remote shell. rsync 3.2.4+ would quote it again
  # (and look for a folder with quotes in its name) without RSYNC_OLD_ARGS; older ones ignore it.
  RSYNC_OLD_ARGS=1 rsync -r --progress -e "ssh -o BatchMode=yes" "$@" "$dest" 2>"$log.err" &
  echo "PID $!"
  wait $!
  echo "EXIT $?"
) >"$log" 2>&1 </dev/null &
