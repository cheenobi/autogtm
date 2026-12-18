set -eu
if ! command -v ffprobe >/dev/null || ! ffmpeg -hide_banner -filters 2>/dev/null | grep -q drawtext || ! command -v ip >/dev/null || ! test -f /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf; then
  elevate=""
  if test "$(id -u)" != "0"; then elevate="sudo -n"; fi
  $elevate apt-get update -qq
  $elevate env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg fonts-dejavu-core iproute2
fi
ffprobe -version | head -1
ffmpeg -hide_banner -encoders 2>/dev/null | grep libx264
ffmpeg -hide_banner -filters 2>/dev/null | grep drawtext
