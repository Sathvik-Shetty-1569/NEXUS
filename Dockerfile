# ---- Stage 1: build the Next.js frontend (static export) ----
FROM node:20-slim AS frontend-build
WORKDIR /frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build
# Output lands in /frontend/out (see frontend/next.config.ts: output: "export")

# ---- Stage 2: the actual app image ----
FROM python:3.11-slim

WORKDIR /code

COPY requirements.txt .

# Install CPU-only torch FIRST -- otherwise pip pulls the default GPU
# build (2GB+ of unused CUDA/NVIDIA libraries), since neither Docker
# Desktop nor Render's servers have a GPU to use it with anyway.
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu

RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY scripts ./scripts

# Replace the old static/index.html with the built Next.js export. This is
# the same StaticFiles(directory="app/static") mount in app/api/main.py --
# nothing there needs to change, only what's inside app/static.
RUN rm -rf app/static
COPY --from=frontend-build /frontend/out ./app/static

RUN mkdir -p /code/data

EXPOSE 8000

# Render (and similar PaaS) inject $PORT and expect the app to bind to it;
# default to 8000 for local docker-compose use where $PORT isn't set.
CMD ["sh", "-c", "uvicorn app.api.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
