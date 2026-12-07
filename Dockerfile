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
COPY examples/profiles /profiles
COPY examples/schemas /schemas
COPY examples/consumers /consumers
COPY examples/modules /modules
COPY --from=build /src/modules/js-runner.wasm /modules/js-runner.wasm
USER openevents
ENV OPENEVENTS_DATA=/data OPENEVENTS_ADDR=0.0.0.0:8080
VOLUME /data
EXPOSE 8080
CMD ["openevents"]
