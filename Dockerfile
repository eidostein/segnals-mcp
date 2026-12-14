FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci --production=false
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

FROM node:20-alpine

LABEL maintainer="Segnals <support@segnals.com>"
LABEL org.opencontainers.image.title="Segnals MCP Server"
LABEL org.opencontainers.image.description="Manage algorithmic trading bots via AI agents"
LABEL org.opencontainers.image.url="https://github.com/eidostein/segnals-mcp"
LABEL org.opencontainers.image.source="https://github.com/eidostein/segnals-mcp"
LABEL org.opencontainers.image.licenses="MIT"
LABEL org.opencontainers.image.version="0.3.1"
LABEL io.modelcontextprotocol.server.name="io.github.eidostein/segnals-mcp"

WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY --from=builder /app/dist ./dist/
COPY docs/ ./docs/
COPY AGENTS.md README.md LICENSE llms.txt ./

# API key must be provided at runtime:
#   docker run --rm -i -e SEGNALS_API_KEY ghcr.io/eidostein/segnals-mcp:latest
# The hosted connector (docs/HOSTED.md) takes no key and listens on PORT (8080):
#   docker run -d -p 127.0.0.1:8080:8080 -e SEGNALS_MCP_TRANSPORT=http -e SEGNALS_MCP_PUBLIC_URL -e SEGNALS_RESOURCE_SECRET ghcr.io/eidostein/segnals-mcp:latest
EXPOSE 8080
ENTRYPOINT ["node", "dist/index.js"]
