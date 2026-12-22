#!/bin/sh
# tunnel.sh TARGET PORT: prints a port on this computer that reaches PORT on TARGET's
# localhost, through an ssh tunnel. A tunnel already open for it is reused; a new one
# stays open in the background until ssh or this computer stops.
target=$1 port=$2
# An open tunnel: ssh -f ... -L <here>:localhost:<port> <target>
# Only this user's ssh, and only if that very process is the one listening on the port:
# another account's look-alike process or listener is never reused.
# ps, not pgrep: only ps prints whole command lines the same way on macOS and Linux.
ps -ww -U "$(id -u)" -o pid=,args= | grep "[s]sh -f -N" | sed -n "s/^ *\([0-9]*\) .* -L \([0-9]*\):localhost:$port $target\$/\1 \2/p" |
while read -r pid here; do
  if lsof -a -nP -p "$pid" -iTCP:"$here" -sTCP:LISTEN >/dev/null 2>&1; then echo "$here"; exit 3; fi
done
[ $? -eq 3 ] && exit 0
# The same number when it's free here (so the page keeps its own address), else the next free one.
here=$port
[ "$here" -lt 1024 ] && here=$((8000 + port))
while lsof -nP -iTCP:"$here" -sTCP:LISTEN >/dev/null 2>&1; do here=$((here + 1)); done
ssh -f -N -o ExitOnForwardFailure=yes -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=30 \
  -L "$here:localhost:$port" "$target" </dev/null >/dev/null || exit 1
echo "$here"
