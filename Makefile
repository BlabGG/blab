.PHONY: dev-server dev-web dev-livekit prod-livekit install-livekit build-server build-web install

# Development
dev-server:
	cd server && go run ./cmd/server

dev-web:
	cd web && npm run dev -- --host 0.0.0.0

dev-livekit:
	docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server --dev --bind 0.0.0.0

prod-livekit:
	docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server --dev --bind 0.0.0.0 --node-ip 192.99.16.14

# Install LiveKit server binary (alternative to Docker)
install-livekit:
	curl -sSL https://get.livekit.io/cli | bash

# Build
build-server:
	cd server && go build -o banter-server ./cmd/server

build-web:
	cd web && npm run build

# Setup
install:
	cd server && go mod download
	cd web && npm install
