#!/bin/sh
# send.sh LOG DEST SRC...: copies the files and folders SRC to DEST (host:folder/) with
# rsync over ssh, in the background. LOG gets "TOTAL <bytes>", "PID <rsync>", rsync's
# --progress output, then "EXIT <code>"; LOG.err gets rsync's errors. The sidebar reads it for the progress bar.
log=$1 dest=$2
shift 2
mkdir -p "$(dirname "$log")"
(
  # ponytail: macOS stat; Linux would need stat -c %s.
  total=$(find "$@" -type f -exec stat -f %z {} + 2>/dev/null | awk '{s += $1} END {print s + 0}')
  echo "TOTAL $total"
  rsync -r --progress -e "ssh -o BatchMode=yes" "$@" "$dest" 2>"$log.err" &
  echo "PID $!"
  wait $!
  echo "EXIT $?"
) >"$log" 2>&1 </dev/null &
