#!/bin/bash
# Post the two Parth Jairam reels, poll, download the MP4, ffprobe it. Never prints the key or download URL.
set -euo pipefail
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
env_file="$root/.env.montage.local"
origin=$(grep "^MONTAGE_API_URL=" "$env_file" | cut -d= -f2- || true)
origin=${origin:-https://montage.typefloat.com}
key=$(grep "^MONTAGE_API_KEY=" "$env_file" | cut -d= -f2-)
ua='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0 Safari/537.36'
dir=/tmp/stanconnect-montage; mkdir -p "$dir"
id=${1:-$(uuidgen | tr '[:upper:]' '[:lower:]')}
echo "job $id"
curl -sS -A "$ua" "$origin/v1/montages" -H "Authorization: Bearer $key" -H "Idempotency-Key: $id" -H 'Content-Type: application/json' \
  --data '{"links":["https://www.instagram.com/reel/DcLA633pvGy/","https://www.instagram.com/reel/DaxaUy-v9L4/"],"name":"Parth Jairam"}' -o "$dir/job.json" 2>"$dir/curl.err"
for i in $(seq 1 180); do
  curl -sS -A "$ua" "$origin/v1/montages/$id" -H "Authorization: Bearer $key" -o "$dir/job.json" 2>"$dir/curl.err" || true
  status=$(python3 -I -c "import json;d=json.load(open('$dir/job.json'));print(d.get('status') or d.get('error') or '?')" 2>/dev/null || echo '?')
  echo "$(date +%H:%M:%S) $status"
  case "$status" in
    ready) break ;;
    failed|unauthorized|not_found|setup_required|idempotency_conflict|invalid*|*\ *) python3 -I -c "import json;d=json.load(open('$dir/job.json'));print('message:', d.get('message') or d.get('error'))"; exit 1 ;;
  esac
  sleep 20
done
[ "$status" = ready ] || { echo timed out; exit 1; }
path=$(python3 -I -c "import json;print(json.load(open('$dir/job.json'))['videoUrl'])")
curl -sS -A "$ua" "$origin$path" -o "$dir/cloud-montage.mp4" 2>"$dir/curl.err"
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate -of compact "$dir/cloud-montage.mp4"
