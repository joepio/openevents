FROM node:24-bookworm-slim AS werkplek
WORKDIR /ui
COPY werkplek/package*.json ./
RUN npm ci --no-audit --no-fund
COPY werkplek/src ./src
COPY werkplek/vite.config.js werkplek/vite.kaart.config.js werkplek/tsconfig.json ./
RUN npm run check && npm run build

FROM rust:1-bookworm AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates crates
COPY modules/js-runner modules/js-runner
RUN rustup target add wasm32-wasip1 && modules/js-runner/build.sh
RUN cargo build --release -p openevents-server -p openevents-sim -p openevents-consumers

FROM debian:bookworm-slim
RUN useradd --system --home /data openevents && mkdir -p /data && chown openevents /data
COPY --from=build /src/target/release/openevents /src/target/release/openevents-sim /src/target/release/openevents-consumers /usr/local/bin/
COPY --from=werkplek /ui/dist /werkplek/dist
COPY examples/profiles /profiles
COPY examples/schemas /schemas
COPY examples/consumers /consumers
COPY examples/modules /modules
COPY diensten /diensten
COPY --from=build /src/modules/js-runner.wasm /modules/js-runner.wasm
USER openevents
# The commit, for errors and feedback: docker build --build-arg RELEASE=$(git rev-parse --short HEAD)
ARG RELEASE=
ENV OPENEVENTS_RELEASE=$RELEASE
ENV OPENEVENTS_DATA=/data OPENEVENTS_DIENSTEN=/diensten OPENEVENTS_ADDR=0.0.0.0:8080
VOLUME /data
EXPOSE 8080
CMD ["openevents"]
