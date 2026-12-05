FROM --platform=linux/amd64 python:3.12-slim-bookworm

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && pip install --no-cache-dir 'yt-dlp>=2026.11.1' 'curl-cffi>=0.13' \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server.py /app/server.py
ENV HOME=/tmp XDG_CACHE_HOME=/tmp TMPDIR=/tmp
USER nobody
EXPOSE 8080
CMD ["python", "-u", "/app/server.py"]
