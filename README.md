# CefasDB + Node.js: user preferences

A dependency-free Node.js CLI that stores a nested user-preferences document in [CefasDB](https://github.com/CefasDB/cefasdb-core). It uses built-in `fetch`, illustrates the `M`, `S`, and `BOOL` attribute encodings, and distinguishes a missing user from one with `emailDigest: false`.

## Run with Docker Compose

With Docker and Compose running, from this project directory:

```sh
docker compose up --build
```

The app waits for CefasDB to pass `/readyz`, prints the JSON result and exits with code 0. The database stays running. Stop with `docker compose down`; data remains in the named volume. `docker compose down -v` also deletes that data.

The database image uses the checksum-verified CefasDB v0.9.4 release binary (Linux amd64/arm64), persistent storage, and a durable single-node profile inspired by CefasDB's `deploy/docker-compose.yml`. The database is only available on the Compose network.

## Run without Docker

Requires Node.js 22+. Download the `cefas-server` binary for your platform from the [CefasDB v0.9.4 release](https://github.com/CefasDB/cefasdb-core/releases/tag/v0.9.4) and start it in a separate terminal (Linux x86-64 shown):

```sh
chmod +x cefas-server-linux-amd64
./cefas-server-linux-amd64 -data ./demo-data -http 127.0.0.1:8080
```

```sh
npm start
```

Set `CEFAS_URL` to override the database URL. The demo uses `node_preferences` and can be rerun with the same sample data.

Expected output:

```json
{"saved":{"theme":"dark","emailDigest":false},"missing":null}
```
