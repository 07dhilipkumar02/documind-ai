#!/usr/bin/env bash
# One-command setup + deploy of DocuMind on a fresh Ubuntu server (tested target: Oracle Cloud free tier, Ampere A1).
#
#   curl -fsSL https://raw.githubusercontent.com/07dhilipkumar02/documind-ai/main/deploy/setup-server.sh -o setup.sh
#   bash setup.sh
#
# Safe to run again: it updates the code, keeps the existing .env (and data), and rebuilds.
# Optional: DOMAIN=documind.example.com bash setup.sh   (otherwise a free <ip>.sslip.io address is used)
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/07dhilipkumar02/documind-ai.git}"
APP_DIR="${APP_DIR:-$HOME/documind-ai}"
COMPOSE_FILE="docker-compose.prod.yml"

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!! %s\033[0m\n' "$*"; }

if [ "$(id -u)" -eq 0 ]; then SUDO=""; else SUDO="sudo"; fi

# ---- 1. Docker ----
if ! command -v docker >/dev/null 2>&1; then
  step "Installing Docker"
  curl -fsSL https://get.docker.com | $SUDO sh
fi
$SUDO systemctl enable --now docker >/dev/null 2>&1 || true
if docker info >/dev/null 2>&1; then DOCKER="docker"; else
  DOCKER="$SUDO docker"
  $SUDO usermod -aG docker "$USER" 2>/dev/null || true # takes effect at next login
fi
if ! command -v git >/dev/null 2>&1; then $SUDO apt-get update -qq && $SUDO apt-get install -y -qq git; fi

# ---- 2. Firewall: Oracle's Ubuntu images reject everything except SSH by default ----
step "Opening ports 80 and 443 in the server firewall"
for rule in "-p tcp --dport 80" "-p tcp --dport 443" "-p udp --dport 443"; do
  # shellcheck disable=SC2086
  $SUDO iptables -C INPUT $rule -m state --state NEW -j ACCEPT 2>/dev/null \
    || $SUDO iptables -I INPUT 1 $rule -m state --state NEW -j ACCEPT
done
if command -v netfilter-persistent >/dev/null 2>&1; then $SUDO netfilter-persistent save >/dev/null 2>&1 || true; fi
if command -v ufw >/dev/null 2>&1 && grep -q "Status: active" <<<"$($SUDO ufw status 2>/dev/null)"; then
  $SUDO ufw allow 80/tcp >/dev/null; $SUDO ufw allow 443/tcp >/dev/null; $SUDO ufw allow 443/udp >/dev/null
fi

# ---- 3. Swap on small machines (image builds need memory) ----
mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$mem_mb" -lt 3500 ] && [ -z "$(swapon --show 2>/dev/null)" ]; then
  step "Adding 2 GB swap (only ${mem_mb} MB RAM)"
  $SUDO fallocate -l 2G /swapfile && $SUDO chmod 600 /swapfile && $SUDO mkswap /swapfile >/dev/null && $SUDO swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | $SUDO tee -a /etc/fstab >/dev/null
fi

# ---- 4. Code ----
if [ -d "$APP_DIR/.git" ]; then
  step "Updating the code in $APP_DIR"
  git -C "$APP_DIR" pull --ff-only
else
  step "Downloading the code to $APP_DIR"
  git clone --depth 1 "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"

# ---- 5. Configuration (.env) ----
if [ ! -f .env ]; then
  step "Creating .env"
  if [ -n "${DOMAIN:-}" ]; then
    site="$DOMAIN"
  else
    ip=$(curl -fsS4 https://api.ipify.org || curl -fsS4 https://ifconfig.me)
    site="$(echo "$ip" | tr . -).sslip.io"
  fi
  gemini_key="${GEMINI_API_KEY:-}"
  while [ -z "$gemini_key" ]; do
    read -rsp "Paste your Gemini API key (input is hidden), then press Enter: " gemini_key </dev/tty; echo
  done
  umask 077
  cat > .env <<EOF
SITE_ADDRESS=$site
PUBLIC_URL=https://$site
POSTGRES_PASSWORD=$(openssl rand -hex 32)
JWT_SECRET=$(openssl rand -hex 32)
GEMINI_API_KEY=$gemini_key
EOF
  echo "Saved $APP_DIR/.env (readable only by you)."
else
  step "Keeping the existing .env"
fi
site=$(grep '^SITE_ADDRESS=' .env | cut -d= -f2-)

# ---- 6. Build and start ----
step "Building and starting DocuMind (the first build takes several minutes)"
$DOCKER compose -f "$COMPOSE_FILE" up -d --build --wait

# ---- 7. Check it from the outside, through HTTPS ----
step "Waiting for https://$site (getting the HTTPS certificate)"
for _ in $(seq 1 36); do
  if curl -fsS "https://$site/api/health" >/dev/null 2>&1; then
    printf '\n\033[1;32mDocuMind is live: https://%s\033[0m\n' "$site"
    echo "Open it and create your account."
    exit 0
  fi
  sleep 5
done
warn "The app is running, but https://$site isn't reachable yet."
warn "Most likely ports 80/443 are closed in the cloud firewall (Oracle: VCN > Security List > Ingress Rules)."
warn "Then check: $DOCKER compose -f $COMPOSE_FILE logs caddy"
exit 1
