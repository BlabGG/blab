.PHONY: dev-server dev-web dev-desktop dev-livekit prod-livekit install-livekit build-server build-web build-desktop build-ios run-ios run-ios-device reset-ios-device test-ios release-ios-preflight bump-ios-build upload-ios-testflight package-desktop install e2e e2e-ui

# Development
dev-server:
	cd server && go run ./cmd/server

dev-web:
	cd web && npm run dev -- --host 0.0.0.0 --port 5173 --strictPort

dev-desktop:
	cd desktop && npm run dev

dev-livekit:
	docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server --dev --bind 0.0.0.0

prod-livekit:
	docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server --dev --bind 0.0.0.0 --node-ip 192.99.16.14

# Install LiveKit server binary (alternative to Docker)
install-livekit:
	curl -sSL https://get.livekit.io/cli | bash

# Build
build-server:
	cd server && go build -o blab-server ./cmd/server

build-web:
	cd web && npm run build

build-desktop:
	cd desktop && npm run build

build-ios:
	./iOS/scripts/build.sh

run-ios:
	./iOS/scripts/run.sh

run-ios-device:
	./iOS/scripts/run-device.sh

reset-ios-device:
	./iOS/scripts/reset-device.sh

test-ios:
	./iOS/scripts/test.sh

release-ios-preflight:
	./iOS/scripts/release-preflight.sh

bump-ios-build:
	./iOS/scripts/bump-build.sh

upload-ios-testflight:
	./iOS/scripts/upload-testflight.sh

package-desktop:
	cd desktop && npm run package

# E2E Testing
e2e:
	npm run -w e2e test

e2e-ui:
	npm run -w e2e test:ui

# Setup
install:
	cd server && go mod download
	npm install
